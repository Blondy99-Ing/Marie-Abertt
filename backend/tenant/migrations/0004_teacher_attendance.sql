CREATE TABLE students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  global_user_id uuid,
  registration_number varchar(80) NOT NULL UNIQUE,
  first_name varchar(120) NOT NULL,
  last_name varchar(120) NOT NULL,
  email varchar(254),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  atomic_group_id uuid NOT NULL REFERENCES atomic_groups(id) ON DELETE RESTRICT,
  valid_from date NOT NULL,
  valid_to date,
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  UNIQUE (student_id, atomic_group_id, valid_from),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX student_enrollments_group_dates ON student_enrollments (atomic_group_id, valid_from, valid_to);

CREATE TABLE attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id uuid NOT NULL REFERENCES course_occurrences(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL CHECK (status IN ('present', 'absent')),
  marked_by uuid NOT NULL,
  marked_at timestamptz NOT NULL DEFAULT now(),
  note varchar(250),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (occurrence_id, student_id)
);

CREATE INDEX attendance_records_occurrence ON attendance_records (occurrence_id);

INSERT INTO permissions (code, module_code, description)
VALUES ('attendance.self', 'attendance', 'Faire l''appel de ses cours')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_code)
SELECT id, 'attendance.self' FROM roles WHERE code = 'enseignant'
ON CONFLICT DO NOTHING;
