BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE campus (
    id text PRIMARY KEY,
    version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
    now_minute bigint NOT NULL,
    state jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(state) = 'object')
);

-- A room or court has one unit. A gear pool has one row per physical item.
CREATE TABLE unit (
    campus_id text NOT NULL REFERENCES campus,
    id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('space', 'gear')),
    resource_id text NOT NULL,
    PRIMARY KEY (campus_id, id)
);

CREATE UNIQUE INDEX one_space_per_resource
    ON unit (campus_id, resource_id) WHERE kind = 'space';
CREATE INDEX gear_pool ON unit (campus_id, resource_id, id) WHERE kind = 'gear';

CREATE TABLE plan (
    campus_id text NOT NULL REFERENCES campus,
    id text NOT NULL,
    owner_id text NOT NULL,
    request jsonb NOT NULL CHECK (jsonb_typeof(request) = 'object'),
    status text NOT NULL CHECK (status <> ''),
    period int8range NOT NULL CHECK (
        NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period)
    ),
    enqueue_order bigint CHECK (enqueue_order >= 0),
    CHECK ((status = 'queued') = (enqueue_order IS NOT NULL)),
    holds_units boolean GENERATED ALWAYS AS
        (status IN ('confirmed', 'checked_in', 'closed')) STORED,
    PRIMARY KEY (campus_id, id),
    UNIQUE (campus_id, id, period, holds_units)
);

-- Queue membership changes with plan status, so there is no second copy to sync.
CREATE INDEX standby_queue ON plan (campus_id, enqueue_order, id)
    WHERE status = 'queued';

CREATE TABLE allocation (
    campus_id text NOT NULL,
    plan_id text NOT NULL,
    unit_id text NOT NULL,
    period int8range NOT NULL,
    holds_units boolean NOT NULL DEFAULT true CHECK (holds_units),
    PRIMARY KEY (campus_id, plan_id, unit_id),
    FOREIGN KEY (campus_id, unit_id) REFERENCES unit,
    -- Every part must use the owning plan's exact period and holding status.
    FOREIGN KEY (campus_id, plan_id, period, holds_units)
        REFERENCES plan (campus_id, id, period, holds_units),
    CONSTRAINT unit_available EXCLUDE USING gist (
        campus_id WITH =, unit_id WITH =, period WITH &&
    )
);

CREATE TABLE receipt (
    campus_id text NOT NULL REFERENCES campus,
    version bigint NOT NULL CHECK (version > 0),
    command_id text NOT NULL,
    actor_id text NOT NULL,
    body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (campus_id, version),
    UNIQUE (campus_id, command_id)
);

CREATE TABLE alert (
    campus_id text NOT NULL,
    version bigint NOT NULL,
    id text NOT NULL,
    recipient_id text NOT NULL,
    body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
    PRIMARY KEY (campus_id, version, id),
    FOREIGN KEY (campus_id, version) REFERENCES receipt
);

CREATE INDEX alert_inbox ON alert (campus_id, recipient_id, version, id);

CREATE FUNCTION reject_history_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END
$$;

CREATE TRIGGER receipt_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON receipt
    FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER alert_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON alert
    FOR EACH STATEMENT EXECUTE FUNCTION reject_history_change();

COMMIT;
