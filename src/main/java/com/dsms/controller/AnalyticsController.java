package com.dsms.controller;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api")
public class AnalyticsController {
    private final JdbcTemplate jdbc;
    public AnalyticsController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/history")
    public List<Map<String, Object>> history(@RequestAttribute("userId") long userId,
            @RequestParam(name = "structureId", required = false) Long structureId, @RequestParam(name = "type", required = false) String type,
            @RequestParam(name = "op", required = false) String op, @RequestParam(name = "limit", defaultValue = "200") int limit) {
        StringBuilder sql = new StringBuilder(
            "SELECT log_id, structure_id, structure_name, type_name, op_name, detail, op_value, op_position, status, exec_time_us, " +
            "DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s') AS created_at FROM v_operation_history WHERE user_id=?");
        List<Object> a = new ArrayList<>(List.of(userId));
        if (structureId != null) { sql.append(" AND structure_id=?"); a.add(structureId); }
        if (type != null && !type.isBlank()) { sql.append(" AND type_name=?"); a.add(type); }
        if (op != null && !op.isBlank()) { sql.append(" AND op_name=?"); a.add(op); }
        sql.append(" ORDER BY log_id DESC LIMIT ?"); a.add(Math.min(Math.max(limit, 1), 1000));
        return jdbc.queryForList(sql.toString(), a.toArray());
    }

    @GetMapping("/analytics/summary")
    public Map<String, Object> summary(@RequestAttribute("userId") long userId) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("totals", jdbc.queryForMap("SELECT total_operations, structures, snapshots, algorithm_runs, " +
            "DATE_FORMAT(last_active,'%Y-%m-%d %H:%i:%s') AS last_active FROM v_user_dashboard WHERE user_id=?", userId));
        m.put("byOp", jdbc.queryForList("SELECT ot.op_name AS label, COUNT(*) AS value FROM operations_log o " +
            "JOIN operation_types ot ON ot.op_id=o.op_id WHERE o.user_id=? GROUP BY ot.op_name ORDER BY value DESC", userId));
        m.put("byType", jdbc.queryForList("SELECT st.type_name AS label, COUNT(*) AS value FROM operations_log o " +
            "JOIN data_structures ds ON ds.structure_id=o.structure_id JOIN structure_types st ON st.type_id=ds.type_id " +
            "WHERE o.user_id=? GROUP BY st.type_name ORDER BY value DESC", userId));
        m.put("daily", jdbc.queryForList("WITH RECURSIVE d AS (SELECT CURDATE() - INTERVAL 13 DAY AS day UNION ALL " +
            "SELECT day + INTERVAL 1 DAY FROM d WHERE day < CURDATE()) " +
            "SELECT DATE_FORMAT(d.day,'%m-%d') AS label, COUNT(o.log_id) AS value FROM d " +
            "LEFT JOIN operations_log o ON DATE(o.created_at)=d.day AND o.user_id=? GROUP BY d.day ORDER BY d.day", userId));
        return m;
    }

    @GetMapping("/analytics/algorithms")
    public List<Map<String, Object>> algorithms(@RequestAttribute("userId") long userId) {
        return jdbc.queryForList("SELECT algorithm, category, best_case, avg_case, worst_case, space_complexity, runs, avg_ms, min_ms, max_ms, " +
            "avg_comparisons, avg_swaps, avg_input_size, RANK() OVER (PARTITION BY category ORDER BY avg_ms) AS speed_rank " +
            "FROM v_algorithm_performance WHERE user_id=? ORDER BY category, avg_ms", userId);
    }

    @GetMapping("/analytics/runs")
    public List<Map<String, Object>> runs(@RequestAttribute("userId") long userId) {
        return jdbc.queryForList("SELECT a.name AS algorithm, a.category, r.input_size, r.exec_time_ms, r.comparisons, r.swaps, " +
            "DATE_FORMAT(r.created_at,'%Y-%m-%d %H:%i:%s') AS created_at FROM algorithm_runs r " +
            "JOIN algorithms a ON a.algorithm_id=r.algorithm_id WHERE r.user_id=? ORDER BY r.run_id DESC LIMIT 300", userId);
    }
}
