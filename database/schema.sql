-- =====================================================================
-- Interactive Data Structure Management System  |  MySQL 8.0+
-- Run whole file in MySQL Workbench (File > Open SQL Script > Execute)
-- =====================================================================
DROP DATABASE IF EXISTS dsms;
CREATE DATABASE dsms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dsms;

-- ---------------------------- TABLES (3NF) ---------------------------
CREATE TABLE users (
  user_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL,
  email         VARCHAR(120) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  op_count      INT UNSIGNED NOT NULL DEFAULT 0,        -- maintained by trigger
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login    DATETIME NULL,
  last_active   DATETIME NULL,
  CONSTRAINT uq_users_username UNIQUE (username),
  CONSTRAINT uq_users_email    UNIQUE (email),
  CONSTRAINT chk_username CHECK (CHAR_LENGTH(username) >= 3),
  CONSTRAINT chk_email    CHECK (email LIKE '%_@_%._%')
) ENGINE=InnoDB;

CREATE TABLE user_sessions (
  token      CHAR(36) PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_sess_user (user_id),
  INDEX idx_sess_exp (expires_at)
) ENGINE=InnoDB;

CREATE TABLE structure_types (
  type_id     TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type_name   VARCHAR(20) NOT NULL UNIQUE,
  description VARCHAR(120) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE operation_types (
  op_id       TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  op_name     VARCHAR(20) NOT NULL UNIQUE,
  is_mutating BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;

CREATE TABLE algorithms (
  algorithm_id     TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name             VARCHAR(40) NOT NULL UNIQUE,
  category         ENUM('SORTING','GRAPH') NOT NULL,
  best_case        VARCHAR(20) NOT NULL,
  avg_case         VARCHAR(20) NOT NULL,
  worst_case       VARCHAR(20) NOT NULL,
  space_complexity VARCHAR(20) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE data_structures (
  structure_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NOT NULL,
  type_id      TINYINT UNSIGNED NOT NULL,
  name         VARCHAR(80) NOT NULL,
  data_json    JSON NOT NULL,
  size         INT NOT NULL DEFAULT 0,
  current_seq  INT NOT NULL DEFAULT 0,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ds_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_ds_type FOREIGN KEY (type_id) REFERENCES structure_types(type_id),
  CONSTRAINT uq_ds_name UNIQUE (user_id, type_id, name),
  CONSTRAINT chk_ds_size CHECK (size >= 0),
  CONSTRAINT chk_ds_seq  CHECK (current_seq >= 0),
  INDEX idx_ds_user_type (user_id, type_id)
) ENGINE=InnoDB;

-- Versioned states: powers undo / redo (current_seq points into this table)
CREATE TABLE state_history (
  history_id   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  structure_id INT UNSIGNED NOT NULL,
  seq          INT NOT NULL,
  state_json   JSON NOT NULL,
  size         INT NOT NULL DEFAULT 0,
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_sh_ds FOREIGN KEY (structure_id) REFERENCES data_structures(structure_id) ON DELETE CASCADE,
  CONSTRAINT uq_sh UNIQUE (structure_id, seq)
) ENGINE=InnoDB;

CREATE TABLE structure_snapshots (
  snapshot_id  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  structure_id INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  label        VARCHAR(80) NOT NULL,
  data_json    JSON NOT NULL,
  size         INT NOT NULL DEFAULT 0,
  saved_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_snap_ds   FOREIGN KEY (structure_id) REFERENCES data_structures(structure_id) ON DELETE CASCADE,
  CONSTRAINT fk_snap_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_snap_ds (structure_id, saved_at)
) ENGINE=InnoDB;

CREATE TABLE operations_log (
  log_id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id        INT UNSIGNED NOT NULL,
  structure_id   INT UNSIGNED NULL,                 -- NULL after structure is dropped
  structure_name VARCHAR(80) NULL,                  -- kept for audit after drop
  op_id          TINYINT UNSIGNED NOT NULL,
  detail         VARCHAR(255) NULL,
  op_value       VARCHAR(255) NULL,
  op_position    INT NULL,
  seq_after      INT NULL,
  status         ENUM('SUCCESS','NOT_FOUND','FAILED') NOT NULL DEFAULT 'SUCCESS',
  exec_time_us   BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_log_user FOREIGN KEY (user_id)      REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_log_ds   FOREIGN KEY (structure_id) REFERENCES data_structures(structure_id) ON DELETE SET NULL,
  CONSTRAINT fk_log_op   FOREIGN KEY (op_id)        REFERENCES operation_types(op_id),
  INDEX idx_log_user_time (user_id, created_at),
  INDEX idx_log_structure (structure_id),
  INDEX idx_log_op (op_id, status)
) ENGINE=InnoDB;

CREATE TABLE algorithm_runs (
  run_id       BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NOT NULL,
  algorithm_id TINYINT UNSIGNED NOT NULL,
  structure_id INT UNSIGNED NULL,
  input_size   INT NOT NULL,
  input_type   VARCHAR(20) NOT NULL DEFAULT 'random',
  comparisons  BIGINT NOT NULL DEFAULT 0,
  swaps        BIGINT NOT NULL DEFAULT 0,
  exec_time_ms DECIMAL(12,4) NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_run_user FOREIGN KEY (user_id)      REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_run_algo FOREIGN KEY (algorithm_id) REFERENCES algorithms(algorithm_id),
  CONSTRAINT fk_run_ds   FOREIGN KEY (structure_id) REFERENCES data_structures(structure_id) ON DELETE SET NULL,
  CONSTRAINT chk_run_vals CHECK (input_size >= 0 AND comparisons >= 0 AND swaps >= 0 AND exec_time_ms >= 0),
  INDEX idx_run_algo_size (algorithm_id, input_size),
  INDEX idx_run_user_time (user_id, created_at)
) ENGINE=InnoDB;

-- Global aggregate maintained by trigger
CREATE TABLE algorithm_stats (
  algorithm_id  TINYINT UNSIGNED PRIMARY KEY,
  total_runs    BIGINT NOT NULL DEFAULT 0,
  total_time_ms DECIMAL(18,4) NOT NULL DEFAULT 0,
  best_time_ms  DECIMAL(12,4) NULL,
  worst_time_ms DECIMAL(12,4) NULL,
  last_run      DATETIME NULL,
  CONSTRAINT fk_stats_algo FOREIGN KEY (algorithm_id) REFERENCES algorithms(algorithm_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- No FK on user_id on purpose: audit rows must outlive the user
CREATE TABLE audit_log (
  audit_id   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  action     VARCHAR(40) NOT NULL,
  details    VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_user (user_id, created_at)
) ENGINE=InnoDB;

-- ---------------------------- LOOKUP DATA ----------------------------
INSERT INTO structure_types(type_name, description) VALUES
 ('STACK','Last-In First-Out'),('QUEUE','First-In First-Out'),('LINKED_LIST','Singly linked list'),
 ('BST','Binary search tree'),('GRAPH','Weighted undirected graph'),('SORT','Array for sorting algorithms');

INSERT INTO operation_types(op_name, is_mutating) VALUES
 ('CREATE',TRUE),('INSERT',TRUE),('DELETE',TRUE),('MODIFY',TRUE),('SORT',TRUE),
 ('SEARCH',FALSE),('TRAVERSE',FALSE),('BENCHMARK',FALSE),
 ('UNDO',TRUE),('REDO',TRUE),('SAVE',FALSE),('RESTORE',TRUE),('DROP',TRUE);

INSERT INTO algorithms(name, category, best_case, avg_case, worst_case, space_complexity) VALUES
 ('Bubble Sort','SORTING','O(n)','O(n^2)','O(n^2)','O(1)'),
 ('Selection Sort','SORTING','O(n^2)','O(n^2)','O(n^2)','O(1)'),
 ('Insertion Sort','SORTING','O(n)','O(n^2)','O(n^2)','O(1)'),
 ('Merge Sort','SORTING','O(n log n)','O(n log n)','O(n log n)','O(n)'),
 ('Quick Sort','SORTING','O(n log n)','O(n log n)','O(n^2)','O(log n)'),
 ('Heap Sort','SORTING','O(n log n)','O(n log n)','O(n log n)','O(1)'),
 ('BFS','GRAPH','O(V+E)','O(V+E)','O(V+E)','O(V)'),
 ('DFS','GRAPH','O(V+E)','O(V+E)','O(V+E)','O(V)'),
 ('Dijkstra','GRAPH','O(V^2)','O(V^2)','O(V^2)','O(V)');

-- ------------------------------ VIEWS --------------------------------
CREATE VIEW v_structure_overview AS
SELECT ds.structure_id, ds.user_id, ds.name, st.type_name, ds.size, ds.current_seq,
       (SELECT MAX(h.seq) FROM state_history h WHERE h.structure_id = ds.structure_id) AS max_seq,
       ds.created_at, ds.updated_at
FROM data_structures ds JOIN structure_types st ON st.type_id = ds.type_id;

CREATE VIEW v_operation_history AS
SELECT o.log_id, o.user_id, u.username, o.structure_id, o.structure_name, st.type_name,
       ot.op_name, o.detail, o.op_value, o.op_position, o.seq_after, o.status, o.exec_time_us, o.created_at
FROM operations_log o
JOIN users u            ON u.user_id = o.user_id
JOIN operation_types ot ON ot.op_id  = o.op_id
LEFT JOIN data_structures ds ON ds.structure_id = o.structure_id
LEFT JOIN structure_types st ON st.type_id = ds.type_id;

CREATE VIEW v_user_dashboard AS
SELECT u.user_id, u.username, u.op_count AS total_operations,
  (SELECT COUNT(*) FROM data_structures d       WHERE d.user_id = u.user_id) AS structures,
  (SELECT COUNT(*) FROM structure_snapshots s   WHERE s.user_id = u.user_id) AS snapshots,
  (SELECT COUNT(*) FROM algorithm_runs r        WHERE r.user_id = u.user_id) AS algorithm_runs,
  u.last_active
FROM users u;

CREATE VIEW v_algorithm_performance AS
SELECT r.user_id, a.algorithm_id, a.name AS algorithm, a.category,
       a.best_case, a.avg_case, a.worst_case, a.space_complexity,
       COUNT(*) AS runs,
       ROUND(AVG(r.exec_time_ms),4) AS avg_ms, MIN(r.exec_time_ms) AS min_ms, MAX(r.exec_time_ms) AS max_ms,
       ROUND(AVG(r.comparisons)) AS avg_comparisons, ROUND(AVG(r.swaps)) AS avg_swaps,
       ROUND(AVG(r.input_size)) AS avg_input_size
FROM algorithm_runs r JOIN algorithms a ON a.algorithm_id = r.algorithm_id
GROUP BY r.user_id, a.algorithm_id, a.name, a.category, a.best_case, a.avg_case, a.worst_case, a.space_complexity;

-- ----------------------------- TRIGGERS ------------------------------
DELIMITER $$

CREATE TRIGGER trg_users_after_insert AFTER INSERT ON users FOR EACH ROW
BEGIN
  INSERT INTO audit_log(user_id, action, details)
  VALUES (NEW.user_id, 'USER_REGISTERED', CONCAT('User ', NEW.username, ' registered'));
END$$

CREATE TRIGGER trg_ds_before_insert BEFORE INSERT ON data_structures FOR EACH ROW
BEGIN
  IF CHAR_LENGTH(TRIM(NEW.name)) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Structure name cannot be empty';
  END IF;
  SET NEW.name = TRIM(NEW.name);
END$$

CREATE TRIGGER trg_ds_before_delete BEFORE DELETE ON data_structures FOR EACH ROW
BEGIN
  INSERT INTO audit_log(user_id, action, details)
  VALUES (OLD.user_id, 'STRUCTURE_DELETED', CONCAT('Structure "', OLD.name, '" (id ', OLD.structure_id, ') deleted'));
END$$

CREATE TRIGGER trg_ops_after_insert AFTER INSERT ON operations_log FOR EACH ROW
BEGIN
  UPDATE users SET op_count = op_count + 1, last_active = NEW.created_at WHERE user_id = NEW.user_id;
END$$

CREATE TRIGGER trg_runs_after_insert AFTER INSERT ON algorithm_runs FOR EACH ROW
BEGIN
  INSERT INTO algorithm_stats(algorithm_id, total_runs, total_time_ms, best_time_ms, worst_time_ms, last_run)
  VALUES (NEW.algorithm_id, 1, NEW.exec_time_ms, NEW.exec_time_ms, NEW.exec_time_ms, NEW.created_at)
  ON DUPLICATE KEY UPDATE
    total_runs    = total_runs + 1,
    total_time_ms = total_time_ms + NEW.exec_time_ms,
    best_time_ms  = LEAST(best_time_ms, NEW.exec_time_ms),
    worst_time_ms = GREATEST(worst_time_ms, NEW.exec_time_ms),
    last_run      = NEW.created_at;
END$$

-- ------------------------ STORED PROCEDURES --------------------------
CREATE PROCEDURE sp_register_user(IN p_username VARCHAR(50), IN p_email VARCHAR(120), IN p_hash VARCHAR(100))
BEGIN
  DECLARE v_id INT UNSIGNED;
  DECLARE EXIT HANDLER FOR 1062 BEGIN ROLLBACK; SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Username or email is already registered'; END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  INSERT INTO users(username, email, password_hash) VALUES (p_username, p_email, p_hash);
  SET v_id = LAST_INSERT_ID();
  COMMIT;
  SELECT v_id AS user_id;
END$$

CREATE PROCEDURE sp_create_structure(IN p_user INT UNSIGNED, IN p_type VARCHAR(20), IN p_name VARCHAR(80), IN p_state JSON)
BEGIN
  DECLARE v_type TINYINT UNSIGNED; DECLARE v_id INT UNSIGNED; DECLARE v_op TINYINT UNSIGNED;
  DECLARE EXIT HANDLER FOR 1062 BEGIN ROLLBACK; SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A structure with this name already exists'; END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT type_id INTO v_type FROM structure_types WHERE type_name = p_type;
  IF v_type IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown structure type'; END IF;
  START TRANSACTION;
  INSERT INTO data_structures(user_id, type_id, name, data_json, size, current_seq) VALUES (p_user, v_type, p_name, p_state, 0, 0);
  SET v_id = LAST_INSERT_ID();
  INSERT INTO state_history(structure_id, seq, state_json, size) VALUES (v_id, 0, p_state, 0);
  SELECT op_id INTO v_op FROM operation_types WHERE op_name = 'CREATE';
  INSERT INTO operations_log(user_id, structure_id, structure_name, op_id, detail, seq_after)
  VALUES (p_user, v_id, TRIM(p_name), v_op, CONCAT('Created ', p_type, ' "', TRIM(p_name), '"'), 0);
  COMMIT;
  SELECT v_id AS structure_id;
END$$

CREATE PROCEDURE sp_apply_operation(
  IN p_user INT UNSIGNED, IN p_sid INT UNSIGNED, IN p_op VARCHAR(20), IN p_detail VARCHAR(255),
  IN p_value VARCHAR(255), IN p_pos INT, IN p_mutates BOOLEAN, IN p_state JSON, IN p_size INT,
  IN p_us BIGINT, IN p_status VARCHAR(20))
BEGIN
  DECLARE v_seq INT; DECLARE v_new INT; DECLARE v_name VARCHAR(80); DECLARE v_opid TINYINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT current_seq, name INTO v_seq, v_name FROM data_structures
   WHERE structure_id = p_sid AND user_id = p_user FOR UPDATE;
  IF v_name IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Structure not found'; END IF;
  SELECT op_id INTO v_opid FROM operation_types WHERE op_name = p_op;
  IF v_opid IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown operation'; END IF;
  SET v_new = v_seq;
  IF p_mutates THEN
    DELETE FROM state_history WHERE structure_id = p_sid AND seq > v_seq;     -- new branch kills redo stack
    SET v_new = v_seq + 1;
    INSERT INTO state_history(structure_id, seq, state_json, size) VALUES (p_sid, v_new, p_state, p_size);
    UPDATE data_structures SET data_json = p_state, size = p_size, current_seq = v_new WHERE structure_id = p_sid;
  END IF;
  INSERT INTO operations_log(user_id, structure_id, structure_name, op_id, detail, op_value, op_position, seq_after, status, exec_time_us)
  VALUES (p_user, p_sid, v_name, v_opid, p_detail, p_value, p_pos, v_new, p_status, p_us);
  COMMIT;
  SELECT v_new AS current_seq, (SELECT MAX(seq) FROM state_history WHERE structure_id = p_sid) AS max_seq;
END$$

CREATE PROCEDURE sp_undo_redo(IN p_user INT UNSIGNED, IN p_sid INT UNSIGNED, IN p_dir VARCHAR(4))
BEGIN
  DECLARE v_seq INT; DECLARE v_max INT; DECLARE v_new INT; DECLARE v_size INT;
  DECLARE v_name VARCHAR(80); DECLARE v_state JSON; DECLARE v_opid TINYINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT current_seq, name INTO v_seq, v_name FROM data_structures
   WHERE structure_id = p_sid AND user_id = p_user FOR UPDATE;
  IF v_name IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Structure not found'; END IF;
  SELECT MAX(seq) INTO v_max FROM state_history WHERE structure_id = p_sid;
  IF p_dir = 'UNDO' THEN
    IF v_seq <= 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Nothing to undo'; END IF;
    SET v_new = v_seq - 1;
  ELSE
    IF v_seq >= v_max THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Nothing to redo'; END IF;
    SET v_new = v_seq + 1;
  END IF;
  SELECT state_json, size INTO v_state, v_size FROM state_history WHERE structure_id = p_sid AND seq = v_new;
  UPDATE data_structures SET data_json = v_state, size = v_size, current_seq = v_new WHERE structure_id = p_sid;
  SELECT op_id INTO v_opid FROM operation_types WHERE op_name = p_dir;
  INSERT INTO operations_log(user_id, structure_id, structure_name, op_id, detail, seq_after)
  VALUES (p_user, p_sid, v_name, v_opid, CONCAT(p_dir, ' to version ', v_new), v_new);
  COMMIT;
  SELECT v_state AS state, v_new AS current_seq, v_max AS max_seq;
END$$

CREATE PROCEDURE sp_save_snapshot(IN p_user INT UNSIGNED, IN p_sid INT UNSIGNED, IN p_label VARCHAR(80))
BEGIN
  DECLARE v_id INT UNSIGNED; DECLARE v_name VARCHAR(80); DECLARE v_seq INT; DECLARE v_opid TINYINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT name, current_seq INTO v_name, v_seq FROM data_structures WHERE structure_id = p_sid AND user_id = p_user FOR UPDATE;
  IF v_name IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Structure not found'; END IF;
  INSERT INTO structure_snapshots(structure_id, user_id, label, data_json, size)
  SELECT structure_id, user_id, p_label, data_json, size FROM data_structures WHERE structure_id = p_sid;
  SET v_id = LAST_INSERT_ID();
  SELECT op_id INTO v_opid FROM operation_types WHERE op_name = 'SAVE';
  INSERT INTO operations_log(user_id, structure_id, structure_name, op_id, detail, seq_after)
  VALUES (p_user, p_sid, v_name, v_opid, CONCAT('Saved snapshot "', p_label, '"'), v_seq);
  COMMIT;
  SELECT v_id AS snapshot_id;
END$$

CREATE PROCEDURE sp_restore_snapshot(IN p_user INT UNSIGNED, IN p_snap INT UNSIGNED)
BEGIN
  DECLARE v_sid INT UNSIGNED; DECLARE v_state JSON; DECLARE v_size INT; DECLARE v_label VARCHAR(80);
  DECLARE v_seq INT; DECLARE v_new INT; DECLARE v_name VARCHAR(80); DECLARE v_opid TINYINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT structure_id, data_json, size, label INTO v_sid, v_state, v_size, v_label
    FROM structure_snapshots WHERE snapshot_id = p_snap AND user_id = p_user;
  IF v_sid IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Snapshot not found'; END IF;
  SELECT current_seq, name INTO v_seq, v_name FROM data_structures WHERE structure_id = v_sid FOR UPDATE;
  DELETE FROM state_history WHERE structure_id = v_sid AND seq > v_seq;
  SET v_new = v_seq + 1;
  INSERT INTO state_history(structure_id, seq, state_json, size) VALUES (v_sid, v_new, v_state, v_size);
  UPDATE data_structures SET data_json = v_state, size = v_size, current_seq = v_new WHERE structure_id = v_sid;
  SELECT op_id INTO v_opid FROM operation_types WHERE op_name = 'RESTORE';
  INSERT INTO operations_log(user_id, structure_id, structure_name, op_id, detail, seq_after)
  VALUES (p_user, v_sid, v_name, v_opid, CONCAT('Restored snapshot "', v_label, '"'), v_new);
  COMMIT;
  SELECT v_sid AS structure_id, v_state AS state, v_new AS current_seq, v_new AS max_seq;
END$$

CREATE PROCEDURE sp_delete_structure(IN p_user INT UNSIGNED, IN p_sid INT UNSIGNED)
BEGIN
  DECLARE v_name VARCHAR(80); DECLARE v_opid TINYINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT name INTO v_name FROM data_structures WHERE structure_id = p_sid AND user_id = p_user FOR UPDATE;
  IF v_name IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Structure not found'; END IF;
  SELECT op_id INTO v_opid FROM operation_types WHERE op_name = 'DROP';
  INSERT INTO operations_log(user_id, structure_id, structure_name, op_id, detail)
  VALUES (p_user, p_sid, v_name, v_opid, CONCAT('Deleted structure "', v_name, '"'));
  DELETE FROM data_structures WHERE structure_id = p_sid;   -- cascades history + snapshots; log FK -> NULL
  COMMIT;
END$$

CREATE PROCEDURE sp_log_algorithm_run(
  IN p_user INT UNSIGNED, IN p_algo VARCHAR(40), IN p_n INT, IN p_type VARCHAR(20),
  IN p_cmp BIGINT, IN p_swaps BIGINT, IN p_ms DECIMAL(12,4), IN p_sid INT UNSIGNED)
BEGIN
  DECLARE v_algo TINYINT UNSIGNED; DECLARE v_id BIGINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT algorithm_id INTO v_algo FROM algorithms WHERE name = p_algo;
  IF v_algo IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown algorithm'; END IF;
  START TRANSACTION;
  INSERT INTO algorithm_runs(user_id, algorithm_id, structure_id, input_size, input_type, comparisons, swaps, exec_time_ms)
  VALUES (p_user, v_algo, p_sid, p_n, p_type, p_cmp, p_swaps, p_ms);
  SET v_id = LAST_INSERT_ID();
  COMMIT;
  SELECT v_id AS run_id;
END$$

DELIMITER ;
