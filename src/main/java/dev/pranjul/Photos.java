package dev.pranjul;

import static org.springframework.http.HttpStatus.*;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.*;
import java.security.Principal;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/photo")
class Photos {
  private final Dating dating;
  private final JdbcTemplate db;

  Photos(Dating dating, JdbcTemplate db) {
    this.dating = dating;
    this.db = db;
  }

  @PostMapping
  void save(@RequestParam MultipartFile file, Principal p) {
    try (var stream = ImageIO.createImageInputStream(file.getInputStream())) {
      var readers = ImageIO.getImageReaders(stream);
      if (!readers.hasNext()) throw new IOException();
      var reader = readers.next();
      try {
        if (!reader.getFormatName().matches("(?i)jpeg|png")) throw new IOException();
        reader.setInput(stream);
        int w = reader.getWidth(0), h = reader.getHeight(0);
        if (w < 100 || h < 100 || w > 4096 || h > 4096 || ((long) w * h) > 8000000L)
          throw new IOException();
        double factor = Math.min(1, 900.0 / Math.max(w, h));
        var out =
            new BufferedImage((int) (w * factor), (int) (h * factor), BufferedImage.TYPE_INT_RGB);
        var graphics = out.createGraphics();
        try {
          graphics.setRenderingHint(
              RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
          graphics.drawImage(reader.read(0), 0, 0, out.getWidth(), out.getHeight(), null);
        } finally {
          graphics.dispose();
        }
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(out, "jpg", bytes);
        db.update(
            "update members set photo=?,photo_key=? where id=?",
            bytes.toByteArray(),
            Accounts.uuid(),
            p.getName());
      } finally {
        reader.dispose();
      }
    } catch (IOException | IllegalArgumentException ex) {
      throw new ResponseStatusException(
          BAD_REQUEST, "Use a JPEG or PNG photo at least 100 pixels wide and tall.");
    }
  }

  @DeleteMapping
  void remove(Principal p) {
    db.update("update members set photo=null,photo_key=null where id=?", p.getName());
  }

  @GetMapping(value = "/{id}/{key}", produces = MediaType.IMAGE_JPEG_VALUE)
  byte[] photo(@PathVariable UUID id, @PathVariable UUID key, Principal p) {
    String a = p.getName(), b = id.toString();
    if (!a.equals(b) && !dating.paired(a, b) && !dating.available(a, b))
      throw new ResponseStatusException(NOT_FOUND);
    return db
        .query(
            "select photo from members where id=? and photo_key=?",
            (r, i) -> r.getBytes(1),
            b,
            key.toString())
        .stream()
        .findFirst()
        .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
  }
}
