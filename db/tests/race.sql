-- The same command runs in two independent psql processes. Only the first
-- client creates the fixture, before either command begins.
SET statement_timeout = '8s';
\if :first
    INSERT INTO campus (id, now_minute) VALUES (:'campus', 0);
    INSERT INTO unit VALUES
        (:'campus', 'court', 'space', 'court'),
        (:'campus', 'spare', 'gear', 'projector'),
        (:'campus', 'last', 'gear', 'projector');
\endif

BEGIN;
\if :use_lock
    SELECT version <> 0 AS stale FROM campus WHERE id = :'campus' FOR UPDATE \gset
    \if :stale
        ROLLBACK;
        \echo stale
        \quit
    \endif
\endif

\if :first
    INSERT INTO plan (campus_id, id, owner_id, request, status, period)
        VALUES (:'campus', 'a', 'alice', '{"projector":1}', 'confirmed', '[0,60)');
    INSERT INTO allocation VALUES (:'campus', 'a', 'last', '[0,60)');
    UPDATE campus SET version = version + 1 WHERE id = :'campus';
    INSERT INTO receipt VALUES (:'campus', 1, 'book-a', 'alice', '{"plan":"a"}');
    INSERT INTO alert VALUES (:'campus', 1, 'won', 'alice', '{"plan":"a"}');

    -- Wake the second client. Require a real wait on this backend before COMMIT.
    \echo ready
    DO $$
    BEGIN
        WHILE NOT EXISTS (
            SELECT FROM pg_stat_activity
            WHERE datname = current_database() AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
        ) LOOP
            PERFORM pg_sleep(0.01);
            PERFORM pg_stat_clear_snapshot();
        END LOOP;
    END
    $$;
\else
    INSERT INTO plan (campus_id, id, owner_id, request, status, period)
        VALUES (:'campus', 'b', 'bob', '{"space":"court","projector":2}', 'confirmed', '[59,90)');
    INSERT INTO allocation VALUES (:'campus', 'b', 'court', '[59,90)');
    INSERT INTO allocation VALUES (:'campus', 'b', 'spare', '[59,90)');
    INSERT INTO allocation VALUES (:'campus', 'b', 'last', '[59,90)');
\endif
COMMIT;
\echo committed
