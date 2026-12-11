USE dsms;
-- Browse raw tables (MySQL Workbench: right-click table > Select Rows)
SELECT * FROM users;               SELECT * FROM data_structures;   SELECT * FROM state_history;
SELECT * FROM structure_snapshots; SELECT * FROM operations_log;    SELECT * FROM algorithm_runs;
SELECT * FROM algorithm_stats;     SELECT * FROM audit_log;         SELECT * FROM user_sessions;

-- Views
SELECT * FROM v_operation_history ORDER BY log_id DESC LIMIT 100;
SELECT * FROM v_user_dashboard;
SELECT * FROM v_algorithm_performance;
SELECT * FROM v_structure_overview;

-- 1. Operations per user with share of total (window function)
SELECT u.username, COUNT(*) AS ops,
       ROUND(100 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct_of_all
FROM operations_log o JOIN users u USING (user_id) GROUP BY u.username ORDER BY ops DESC;

-- 2. Rank algorithms by average time per input size band (RANK + JOIN)
SELECT a.name, r.input_size, ROUND(AVG(r.exec_time_ms),4) AS avg_ms,
       RANK() OVER (PARTITION BY r.input_size ORDER BY AVG(r.exec_time_ms)) AS speed_rank
FROM algorithm_runs r JOIN algorithms a USING (algorithm_id)
WHERE a.category = 'SORTING' GROUP BY a.name, r.input_size ORDER BY r.input_size, speed_rank;

-- 3. Running total of operations per day (CTE + window)
WITH daily AS (SELECT DATE(created_at) d, COUNT(*) c FROM operations_log GROUP BY DATE(created_at))
SELECT d, c, SUM(c) OVER (ORDER BY d) AS running_total FROM daily;

-- 4. Most used operation per structure type (subquery + JOIN)
SELECT type_name, op_name, cnt FROM (
  SELECT st.type_name, ot.op_name, COUNT(*) cnt,
         ROW_NUMBER() OVER (PARTITION BY st.type_name ORDER BY COUNT(*) DESC) rn
  FROM operations_log o
  JOIN data_structures ds ON ds.structure_id = o.structure_id
  JOIN structure_types st ON st.type_id = ds.type_id
  JOIN operation_types ot ON ot.op_id = o.op_id
  GROUP BY st.type_name, ot.op_name) t WHERE rn = 1;

-- 5. Failure rate by operation type (HAVING)
SELECT ot.op_name, COUNT(*) total, SUM(o.status <> 'SUCCESS') failed,
       ROUND(100*SUM(o.status <> 'SUCCESS')/COUNT(*),1) fail_pct
FROM operations_log o JOIN operation_types ot USING (op_id)
GROUP BY ot.op_name HAVING total > 0 ORDER BY fail_pct DESC;

-- 6. Users with structures that have never been modified beyond creation (NOT EXISTS)
SELECT u.username, ds.name FROM data_structures ds JOIN users u USING (user_id)
WHERE NOT EXISTS (SELECT 1 FROM operations_log o WHERE o.structure_id = ds.structure_id AND o.op_id <> (SELECT op_id FROM operation_types WHERE op_name='CREATE'));

-- 7. Zero-filled 14-day activity series (recursive CTE + LEFT JOIN)
WITH RECURSIVE d AS (SELECT CURDATE() - INTERVAL 13 DAY AS day UNION ALL SELECT day + INTERVAL 1 DAY FROM d WHERE day < CURDATE())
SELECT d.day, COUNT(o.log_id) ops FROM d LEFT JOIN operations_log o ON DATE(o.created_at) = d.day GROUP BY d.day ORDER BY d.day;

-- 8. Undo/redo timeline of one structure
SELECT h.seq, h.size, h.created_at, h.state_json, (h.seq = ds.current_seq) AS is_current
FROM state_history h JOIN data_structures ds USING (structure_id) WHERE ds.structure_id = 1 ORDER BY h.seq;

-- 9. Transaction demo (manual rollback)
START TRANSACTION;
  UPDATE users SET op_count = op_count + 100 WHERE user_id = 1;
  SELECT user_id, op_count FROM users WHERE user_id = 1;
ROLLBACK;

-- 10. Index usage check
EXPLAIN SELECT * FROM operations_log WHERE user_id = 1 AND created_at >= NOW() - INTERVAL 1 DAY;
