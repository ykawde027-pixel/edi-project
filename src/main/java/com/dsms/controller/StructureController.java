package com.dsms.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@RestController
@RequestMapping("/api")
public class StructureController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper om;
    public StructureController(JdbcTemplate jdbc, ObjectMapper om) { this.jdbc = jdbc; this.om = om; }

    private static String str(Object o) { return o == null ? null : String.valueOf(o); }
    private static Long lng(Object o) { return o == null ? null : ((Number) o).longValue(); }
    private static Integer integer(Object o) { return o == null ? null : ((Number) o).intValue(); }

    @GetMapping("/structures")
    public List<Map<String, Object>> list(@RequestAttribute("userId") long userId, @RequestParam(required = false) String type) {
        return jdbc.queryForList(
            "SELECT structure_id, name, type_name, size, current_seq, max_seq, " +
            "DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s') AS created_at, DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updated_at " +
            "FROM v_structure_overview WHERE user_id=? AND (? IS NULL OR type_name=?) ORDER BY updated_at DESC, structure_id DESC",
            userId, type, type);
    }

    @PostMapping("/structures")
    public Map<String, Object> create(@RequestAttribute("userId") long userId, @RequestBody Map<String, Object> b) throws Exception {
        return jdbc.queryForMap("CALL sp_create_structure(?,?,?,?)", userId, str(b.get("type")), str(b.get("name")), om.writeValueAsString(b.get("state")));
    }

    @GetMapping("/structures/{id}")
    public Map<String, Object> get(@RequestAttribute("userId") long userId, @PathVariable("id") long id) {
        List<Map<String, Object>> r = jdbc.queryForList(
            "SELECT d.structure_id, d.name, t.type_name, d.data_json AS state, d.size, d.current_seq, " +
            "(SELECT MAX(seq) FROM state_history h WHERE h.structure_id=d.structure_id) AS max_seq " +
            "FROM data_structures d JOIN structure_types t ON t.type_id=d.type_id WHERE d.structure_id=? AND d.user_id=?", id, userId);
        if (r.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Structure not found");
        return r.get(0);
    }

    @DeleteMapping("/structures/{id}")
    public Map<String, Object> delete(@RequestAttribute("userId") long userId, @PathVariable("id") long id) {
        jdbc.update("CALL sp_delete_structure(?,?)", userId, id);
        return Map.of("ok", true);
    }

    @PostMapping("/structures/{id}/operations")
    public Map<String, Object> operation(@RequestAttribute("userId") long userId, @PathVariable("id") long id, @RequestBody Map<String, Object> b) throws Exception {
        boolean mutates = Boolean.TRUE.equals(b.get("mutates"));
        String state = mutates ? om.writeValueAsString(b.get("state")) : null;
        Long us = lng(b.get("execUs"));
        return jdbc.queryForMap("CALL sp_apply_operation(?,?,?,?,?,?,?,?,?,?,?)",
            userId, id, str(b.get("op")), str(b.get("detail")), str(b.get("value")), integer(b.get("position")),
            mutates, state, integer(b.get("size")), us == null ? 0L : us,
            b.get("status") == null ? "SUCCESS" : str(b.get("status")));
    }

    @PostMapping("/structures/{id}/undo")
    public Map<String, Object> undo(@RequestAttribute("userId") long userId, @PathVariable("id") long id) {
        return jdbc.queryForMap("CALL sp_undo_redo(?,?,'UNDO')", userId, id);
    }

    @PostMapping("/structures/{id}/redo")
    public Map<String, Object> redo(@RequestAttribute("userId") long userId, @PathVariable("id") long id) {
        return jdbc.queryForMap("CALL sp_undo_redo(?,?,'REDO')", userId, id);
    }

    @GetMapping("/structures/{id}/snapshots")
    public List<Map<String, Object>> snapshots(@RequestAttribute("userId") long userId, @PathVariable("id") long id) {
        return jdbc.queryForList("SELECT snapshot_id, label, size, DATE_FORMAT(saved_at,'%Y-%m-%d %H:%i:%s') AS saved_at " +
            "FROM structure_snapshots WHERE structure_id=? AND user_id=? ORDER BY snapshot_id DESC", id, userId);
    }

    @PostMapping("/structures/{id}/snapshots")
    public Map<String, Object> saveSnapshot(@RequestAttribute("userId") long userId, @PathVariable("id") long id, @RequestBody Map<String, Object> b) {
        String label = str(b.get("label"));
        if (label == null || label.isBlank()) label = "Snapshot " + new java.text.SimpleDateFormat("MMM d HH:mm:ss").format(new Date());
        return jdbc.queryForMap("CALL sp_save_snapshot(?,?,?)", userId, id, label.trim());
    }

    @PostMapping("/snapshots/{sid}/restore")
    public Map<String, Object> restore(@RequestAttribute("userId") long userId, @PathVariable("sid") long sid) {
        return jdbc.queryForMap("CALL sp_restore_snapshot(?,?)", userId, sid);
    }

    @PostMapping("/algorithm-runs")
    public Map<String, Object> algoRun(@RequestAttribute("userId") long userId, @RequestBody Map<String, Object> b) {
        return jdbc.queryForMap("CALL sp_log_algorithm_run(?,?,?,?,?,?,?,?)", userId, str(b.get("algorithm")), integer(b.get("inputSize")),
            b.get("inputType") == null ? "random" : str(b.get("inputType")), lng(b.get("comparisons")), lng(b.get("swaps")),
            new java.math.BigDecimal(String.valueOf(b.get("execMs"))).setScale(4, java.math.RoundingMode.HALF_UP), lng(b.get("structureId")));
    }
}
