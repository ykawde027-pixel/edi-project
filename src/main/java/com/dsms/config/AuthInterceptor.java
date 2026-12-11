package com.dsms.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import java.util.List;

/** Validates "Authorization: Bearer <token>" against user_sessions and exposes userId. */
@Component
public class AuthInterceptor implements HandlerInterceptor {
    private final JdbcTemplate jdbc;
    public AuthInterceptor(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) throws Exception {
        if ("OPTIONS".equals(req.getMethod())) return true;
        String h = req.getHeader("Authorization");
        if (h != null && h.startsWith("Bearer ")) {
            List<Long> ids = jdbc.queryForList(
                "SELECT user_id FROM user_sessions WHERE token=? AND expires_at>NOW()", Long.class, h.substring(7));
            if (!ids.isEmpty()) { req.setAttribute("userId", ids.get(0)); return true; }
        }
        res.setStatus(401);
        res.setContentType("application/json");
        res.getWriter().write("{\"error\":\"Please sign in\"}");
        return false;
    }
}
