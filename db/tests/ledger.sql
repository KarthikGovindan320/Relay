-- Errors must have the expected SQLSTATE. An unexpected success fails the test.
CREATE FUNCTION pg_temp.expect_error(expected text, statement text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = expected THEN RETURN; END IF;
        RAISE;
    END;
    RAISE EXCEPTION 'expected % from %', expected, statement;
END
$$;

INSERT INTO campus (id, now_minute) VALUES ('east', 10), ('west', 10);
INSERT INTO unit VALUES
    ('east', 'hall', 'space', 'hall'),
    ('east', 'p1', 'gear', 'projector'),
    ('east', 'p2', 'gear', 'projector'),
    ('west', 'hall', 'space', 'hall'),
    ('west', 'court', 'space', 'court');

INSERT INTO plan (campus_id, id, owner_id, request, status, period, enqueue_order) VALUES
    ('east', 'old', 'a', '{"space":"hall"}', 'confirmed', '[10,20)', NULL),
    ('west', 'old', 'a', '{"space":"hall"}', 'confirmed', '[10,20)', NULL),
    ('east', 'next', 'b', '{"space":"hall"}', 'confirmed', '[20,30)', NULL),
    ('east', 'pending', 'c', '{"space":"hall"}', 'pending', '[10,20)', NULL),
    ('east', 'large', 'd', '{"space":"hall","projector":3}', 'queued', '[10,20)', 1),
    ('east', 'film', 'e', '{"space":"hall","projector":2}', 'queued', '[10,20)', 2),
    ('east', 'music', 'f', '{"space":"hall"}', 'queued', '[10,20)', 2);

INSERT INTO allocation (campus_id, plan_id, unit_id, period) VALUES
    ('east', 'old', 'hall', '[10,20)'),
    ('west', 'old', 'hall', '[10,20)'),
    ('east', 'next', 'hall', '[20,30)');

SELECT pg_temp.expect_error('23503', $$INSERT INTO allocation VALUES ('east','old','court','[10,20)')$$);
SELECT pg_temp.expect_error('23503', $$INSERT INTO allocation VALUES ('west','next','court','[20,30)')$$);
SELECT pg_temp.expect_error('23503', $$INSERT INTO allocation VALUES ('east','old','p1','[10,19)')$$);
SELECT pg_temp.expect_error('23503', $$INSERT INTO allocation VALUES ('east','pending','p1','[10,20)')$$);
SELECT pg_temp.expect_error('23514', $$UPDATE plan SET period = 'empty' WHERE id = 'pending'$$);
SELECT pg_temp.expect_error('23514', $$UPDATE plan SET period = '[0,)' WHERE id = 'pending'$$);
SELECT pg_temp.expect_error('23514', $$UPDATE plan SET status = 'queued' WHERE id = 'pending'$$);
SELECT pg_temp.expect_error('23505', $$INSERT INTO unit VALUES ('east','alias','space','hall')$$);

DO $$
BEGIN
    IF (SELECT array_agg(id ORDER BY enqueue_order, id) FROM plan
        WHERE campus_id = 'east' AND status = 'queued') IS DISTINCT FROM ARRAY['large','film','music'] THEN
        RAISE EXCEPTION 'queue order changed';
    END IF;
END
$$;
\echo 'PASS tenant keys, adjacent periods, approval and queue order'

-- Simulate a caller that already selected the first eligible group.
CREATE FUNCTION pg_temp.replace_holder(last_unit text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    current_version bigint;
BEGIN
    SELECT version INTO STRICT current_version FROM campus WHERE id = 'east' FOR UPDATE;
    IF current_version <> 0 THEN RAISE EXCEPTION 'stale command'; END IF;

    DELETE FROM allocation WHERE campus_id = 'east' AND plan_id = 'old';
    UPDATE plan SET status = 'expired' WHERE campus_id = 'east' AND id = 'old';
    UPDATE plan SET status = 'confirmed', enqueue_order = NULL
        WHERE campus_id = 'east' AND id = 'film';

    INSERT INTO allocation VALUES ('east', 'film', 'hall', '[10,20)');
    INSERT INTO allocation VALUES ('east', 'film', 'p1', '[10,20)');
    INSERT INTO allocation VALUES ('east', 'film', last_unit, '[10,20)');

    UPDATE campus SET version = version + 1 WHERE id = 'east'
        RETURNING version INTO current_version;
    INSERT INTO receipt (campus_id, version, command_id, actor_id, body)
        VALUES ('east', current_version, 'promote', 'warden', '{"skipped":"large"}');
    INSERT INTO alert VALUES ('east', current_version, 'won', 'e', '{"plan":"film"}');
END
$$;

SELECT pg_temp.expect_error('23503', $$SELECT pg_temp.replace_holder('missing')$$);
DO $$
BEGIN
    IF (SELECT version FROM campus WHERE id = 'east') IS DISTINCT FROM 0
        OR NOT EXISTS (SELECT FROM allocation WHERE campus_id = 'east' AND plan_id = 'old')
        OR EXISTS (SELECT FROM allocation WHERE plan_id = 'film')
        OR NOT EXISTS (SELECT FROM plan WHERE id = 'film' AND enqueue_order = 2)
        OR EXISTS (SELECT FROM receipt) OR EXISTS (SELECT FROM alert) THEN
        RAISE EXCEPTION 'partial replacement after failure';
    END IF;
END
$$;

BEGIN;
SELECT pg_temp.replace_holder('p2');
COMMIT;
DO $$
BEGIN
    IF (SELECT version FROM campus WHERE id = 'east') IS DISTINCT FROM 1
        OR (SELECT count(*) FROM allocation WHERE plan_id = 'film') <> 3
        OR EXISTS (SELECT FROM allocation WHERE campus_id = 'east' AND plan_id = 'old')
        OR NOT EXISTS (SELECT FROM plan WHERE id = 'large' AND enqueue_order = 1)
        OR NOT EXISTS (SELECT FROM allocation WHERE campus_id = 'west' AND plan_id = 'old')
        OR NOT EXISTS (SELECT FROM receipt JOIN alert USING (campus_id, version)
                       WHERE campus_id = 'east' AND version = 1 AND recipient_id = 'e') THEN
        RAISE EXCEPTION 'incomplete promotion or cross-campus effect';
    END IF;
END
$$;
\echo 'PASS release and replacement, failure restores original holder and queue'

SELECT pg_temp.expect_error('23505', $$INSERT INTO receipt VALUES ('east',2,'promote','warden','{}')$$);
SELECT pg_temp.expect_error('23503', $$INSERT INTO alert VALUES ('west',1,'won','e','{}')$$);
SELECT pg_temp.expect_error('55000', $$UPDATE receipt SET body = '{}'$$);
SELECT pg_temp.expect_error('55000', $$DELETE FROM receipt$$);
SELECT pg_temp.expect_error('55000', $$UPDATE alert SET body = '{}'$$);
SELECT pg_temp.expect_error('55000', $$DELETE FROM alert$$);
SELECT pg_temp.expect_error('55000', $$TRUNCATE receipt, alert$$);
SELECT pg_temp.expect_error('55000', $$TRUNCATE alert$$);
\echo 'PASS command replay key, scoped alerts, immutable receipts and alerts'
