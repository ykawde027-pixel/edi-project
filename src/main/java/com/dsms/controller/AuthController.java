package com.dsms.controller;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder enc;
    public AuthController(JdbcTemplate jdbc, BCryptPasswordEncoder enc) { this.jdbc = jdbc; this.enc = enc; }

    private Map<String, Object> session(long uid, String username) {
        String token = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO user_sessions(token,user_id,expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 24 HOUR))", token, uid);
        jdbc.update("UPDATE users SET last_login=NOW() WHERE user_id=?", uid);
        return Map.of("token", token, "userId", uid, "username", username);
    }

    @PostMapping("/register")
    public Map<String, Object> register(@RequestBody Map<String, String> b) {
        String u = b.getOrDefault("username", "").trim(), e = b.getOrDefault("email", "").trim(), p = b.getOrDefault("password", "");
        if (!u.matches("[A-Za-z0-9_]{3,30}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Username must be 3-30 letters, digits or underscores");
        if (!e.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid email address");
        if (p.length() < 6) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at least 6 characters");
        Map<String, Object> r = jdbc.queryForMap("CALL sp_register_user(?,?,?)", u, e, enc.encode(p));
        return session(((Number) r.get("user_id")).longValue(), u);
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody Map<String, String> b) {
        String id = b.getOrDefault("username", "").trim(), p = b.getOrDefault("password", "");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT user_id, username, password_hash FROM users WHERE username=? OR email=?", id, id);
        if (rows.isEmpty() || !enc.matches(p, (String) rows.get(0).get("password_hash")))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong username or password");
        return session(((Number) rows.get(0).get("user_id")).longValue(), (String) rows.get(0).get("username"));
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(@RequestHeader(value = "Authorization", required = false) String h) {
        if (h != null && h.startsWith("Bearer ")) jdbc.update("DELETE FROM user_sessions WHERE token=?", h.substring(7));
        return Map.of("ok", true);
    }
}
