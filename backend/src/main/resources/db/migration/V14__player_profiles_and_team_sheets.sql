-- Permanent player profiles for team balancing, plus team sheets that need no match.
ALTER TABLE members
 ADD COLUMN primary_position varchar(16) CHECK (primary_position IN ('GOALKEEPER','DEFENDER','MIDFIELDER','FORWARD')),
 ADD COLUMN secondary_position varchar(16) CHECK (secondary_position IN ('GOALKEEPER','DEFENDER','MIDFIELDER','FORWARD')),
 ADD COLUMN attack smallint CHECK (attack BETWEEN 1 AND 5),
 ADD COLUMN defence smallint CHECK (defence BETWEEN 1 AND 5),
 ADD COLUMN passing smallint CHECK (passing BETWEEN 1 AND 5),
 ADD COLUMN fitness smallint CHECK (fitness BETWEEN 1 AND 5),
 ADD COLUMN can_play_goalkeeper boolean NOT NULL DEFAULT false,
 ADD COLUMN preferred_foot varchar(5) CHECK (preferred_foot IN ('RIGHT','LEFT','BOTH')),
 ADD COLUMN player_notes varchar(500),
 ADD CONSTRAINT members_distinct_positions CHECK (secondary_position IS NULL OR secondary_position <> primary_position);

-- Carry over the old free-text preference where it already names a line.
UPDATE members SET primary_position=upper(trim(preferred_position))
 WHERE upper(trim(preferred_position)) IN ('GOALKEEPER','DEFENDER','MIDFIELDER','FORWARD');

CREATE TABLE team_sheets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
 played_on date,
 venue varchar(180),
 starter_limit integer NOT NULL DEFAULT 7 CHECK (starter_limit BETWEEN 2 AND 11),
 home_name varchar(80) NOT NULL DEFAULT 'Home squad',
 away_name varchar(80) NOT NULL DEFAULT 'Away squad',
 home_color varchar(7) NOT NULL DEFAULT '#801735',
 away_color varchar(7) NOT NULL DEFAULT '#475463',
 home_formation varchar(20),
 away_formation varchar(20),
 created_by uuid REFERENCES user_accounts,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE team_sheet_players(
 sheet_id uuid NOT NULL REFERENCES team_sheets ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members,
 side varchar(10) NOT NULL DEFAULT 'UNASSIGNED' CHECK (side IN ('HOME','AWAY','UNASSIGNED')),
 position varchar(16) NOT NULL DEFAULT 'UTILITY' CHECK (position IN ('GOALKEEPER','DEFENDER','MIDFIELDER','FORWARD','UTILITY')),
 starter boolean NOT NULL DEFAULT true,
 pitch_x numeric NOT NULL DEFAULT 50 CHECK (pitch_x BETWEEN 0 AND 100),
 pitch_y numeric NOT NULL DEFAULT 50 CHECK (pitch_y BETWEEN 0 AND 100),
 shirt_number integer CHECK (shirt_number BETWEEN 1 AND 99),
 PRIMARY KEY (sheet_id, member_id)
);
CREATE INDEX idx_team_sheet_players_member ON team_sheet_players(member_id);
