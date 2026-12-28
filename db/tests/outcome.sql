DO $$
DECLARE
    tenant text;
BEGIN
    FOREACH tenant IN ARRAY ARRAY['campus_lock', 'exclusion'] LOOP
        IF (SELECT version FROM campus WHERE id = tenant) IS DISTINCT FROM 1
            OR (SELECT array_agg(id) FROM plan WHERE campus_id = tenant) IS DISTINCT FROM ARRAY['a']
            OR (SELECT array_agg(unit_id) FROM allocation WHERE campus_id = tenant) IS DISTINCT FROM ARRAY['last']
            OR (SELECT array_agg(command_id) FROM receipt WHERE campus_id = tenant) IS DISTINCT FROM ARRAY['book-a']
            OR (SELECT array_agg(recipient_id) FROM alert WHERE campus_id = tenant) IS DISTINCT FROM ARRAY['alice'] THEN
            RAISE EXCEPTION 'expected one complete winner and no losing rows in %', tenant;
        END IF;
    END LOOP;
END
$$;
\echo 'PASS one booking per race, no orphan space or gear allocations'
