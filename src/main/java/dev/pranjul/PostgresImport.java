package dev.pranjul;

import java.sql.*;
import java.util.*;
import javax.sql.DataSource;
import org.slf4j.LoggerFactory;

/** Optional, one-time copy into a fresh Fling schema. Session tickets never cross deployments. */
final class PostgresImport {
  private record Table(String name, String order) {}

  private static final List<Table> TABLES =
      List.of(
          new Table("members", "id"),
          new Table("decisions", "actor,target"),
          new Table("chats", "seq"),
          new Table("reports", "reporter,subject"));

  private PostgresImport() {}

  static void transfer(DataSource source, DataSource destination) throws SQLException {
    try (Connection dst = destination.getConnection();
        Statement sql = dst.createStatement()) {
      dst.setAutoCommit(false);
      try {
        sql.execute("set local lock_timeout='15s'");
        sql.execute(
            "create table if not exists fling_import (id integer primary key, completed_at"
                + " timestamptz not null)");
        sql.execute("lock table fling_import in exclusive mode");
        if (count(dst, "fling_import") > 0) {
          dst.rollback();
          return;
        }
        sql.execute("lock table members, decisions, chats, reports in exclusive mode");
        for (Table t : TABLES)
          if (count(dst, t.name) > 0) throw new SQLException("Destination is not empty");
        try (Connection src = source.getConnection()) {
          src.setReadOnly(true);
          src.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
          src.setAutoCommit(false);
          for (Table table : TABLES) copy(src, dst, table);
          for (Table table : TABLES) verify(src, dst, table);
          src.rollback();
        }
        sql.execute(
            "select setval(pg_get_serial_sequence('chats','seq'),coalesce(max(seq),0)+1,false) from"
                + " chats");
        sql.execute("insert into fling_import values (1,now())");
        dst.commit();
        LoggerFactory.getLogger(PostgresImport.class)
            .info("Fling import committed. All four data tables verified.");
      } catch (SQLException | RuntimeException error) {
        dst.rollback();
        throw error;
      }
    }
  }

  private static long count(Connection c, String table) throws SQLException {
    try (Statement q = c.createStatement();
        ResultSet rows = q.executeQuery("select count(*) from " + table)) {
      rows.next();
      return rows.getLong(1);
    }
  }

  private static void copy(Connection src, Connection dst, Table t) throws SQLException {
    // Only the fixed application table names above are used to build statements.
    try (Statement read = src.createStatement()) {
      read.setFetchSize(8);
      try (ResultSet rows = read.executeQuery("select * from " + t.name)) {
        int width = rows.getMetaData().getColumnCount();
        var fields = new StringJoiner(",");
        for (int i = 1; i <= width; i++) {
          String field = rows.getMetaData().getColumnName(i);
          if (!field.matches("[a-z_]+")) throw new SQLException("Unexpected column");
          fields.add(field);
        }
        var values = String.join(",", Collections.nCopies(width, "?"));
        try (PreparedStatement insert =
            dst.prepareStatement(
                "insert into " + t.name + " (" + fields + ") values (" + values + ")")) {
          while (rows.next()) {
            for (int i = 1; i <= width; i++) insert.setObject(i, rows.getObject(i));
            if (insert.executeUpdate() != 1) throw new SQLException("Unexpected row count");
          }
        }
      }
    }
  }

  private static void verify(Connection src, Connection dst, Table t) throws SQLException {
    String query = "select * from " + t.name + " order by " + t.order;
    try (Statement a = src.createStatement();
        Statement b = dst.createStatement()) {
      a.setFetchSize(8);
      b.setFetchSize(8);
      try (ResultSet left = a.executeQuery(query);
          ResultSet right = b.executeQuery(query)) {
        if (left.getMetaData().getColumnCount() != right.getMetaData().getColumnCount())
          throw new SQLException("Schema mismatch");
        while (left.next()) {
          if (!right.next()) throw new SQLException("Missing row");
          for (int i = 1; i <= left.getMetaData().getColumnCount(); i++) {
            if (!Objects.deepEquals(
                left.getObject(i), right.getObject(left.getMetaData().getColumnName(i))))
              throw new SQLException("Row mismatch");
          }
        }
        if (right.next()) throw new SQLException("Extra row");
      }
    }
  }
}
