# Interactive Data Structure Management System

Stack, Queue, Linked List, BST, Graph and Sorting visualizers backed by Spring Boot and MySQL.
Every operation is stored in MySQL, with undo/redo, snapshots, history and algorithm analytics.

## Prerequisites
JDK 17+, Maven 3.8+, MySQL 8.0+, MySQL Workbench.

## Setup
1. **Create the database.** In MySQL Workbench: File > Open SQL Script > `database/schema.sql` > run all (lightning icon).
   This creates schema `dsms` with 11 tables, 4 views, 5 triggers and 7 stored procedures.
2. **Set credentials.** Edit `src/main/resources/application.properties`, or set env vars `DB_USER` and `DB_PASSWORD`
   (default is `root` / `root`).
3. **Run.**
   ```
   mvn spring-boot:run
   ```
4. Open **http://localhost:8080**, create an account, and start.

## Seeing the data in MySQL Workbench
Refresh the SCHEMAS panel, expand `dsms` > Tables, right-click a table > Select Rows.
`database/queries.sql` has ready-made queries (joins, window functions, CTEs, views, EXPLAIN).

| Table | Content |
|---|---|
| users, user_sessions | accounts (BCrypt hashes) and login tokens |
| data_structures | current state of each structure (JSON) |
| state_history | every version, powers undo/redo |
| structure_snapshots | saved/restorable states |
| operations_log | every operation with timestamp, result, execution time |
| algorithm_runs, algorithm_stats | analytics data (stats maintained by trigger) |
| audit_log | registrations and deletions (trigger-written) |

## Where each DBMS requirement lives
- **Normalization / PK / FK / constraints:** 3NF tables, lookup tables `structure_types`, `operation_types`, `algorithms`; UNIQUE, CHECK, NOT NULL, ENUM, ON DELETE CASCADE / SET NULL.
- **Indexes:** `idx_log_user_time`, `idx_ds_user_type`, `idx_run_algo_size`, and others in `schema.sql`.
- **Views:** `v_structure_overview`, `v_operation_history`, `v_user_dashboard`, `v_algorithm_performance`.
- **Triggers:** user audit, name validation, delete audit, per-user op counter, algorithm stats upsert.
- **Stored procedures with transactions:** `sp_register_user`, `sp_create_structure`, `sp_apply_operation`, `sp_undo_redo`, `sp_save_snapshot`, `sp_restore_snapshot`, `sp_delete_structure`, `sp_log_algorithm_run` (each uses START TRANSACTION / COMMIT / ROLLBACK handler, row locks with FOR UPDATE).
- **Complex queries:** window functions, RANK, recursive CTE, correlated subqueries in `AnalyticsController` and `database/queries.sql`.

## How to use
- **Value / Aux boxes:** each page's hint shows what Aux means (position, new value, target node,weight).
- Graph: Add node `A`, `B`; Add edge Value `A`, Aux `B,4`; Dijkstra Value `A`, Aux `B` for a shortest path.
- Sorting: press Random, choose an algorithm, press Sort. **Benchmark** runs all six algorithms at three sizes and logs them for the analytics page.
- Undo/redo works across inserts, deletes, sorts and restores; a new operation clears the redo branch.

## Project layout
```
database/schema.sql, queries.sql
src/main/java/com/dsms/{config,controller}
src/main/resources/static/{index.html,css,js}   (served by Spring Boot)
```
