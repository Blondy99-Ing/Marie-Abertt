-- Affecter un enseignant devient un droit à part : le planificateur le reçoit sans pouvoir modifier les cursus.
INSERT INTO permissions (code, module_code, description)
VALUES ('assignments.manage', 'assignments', 'Affecter les enseignants aux cours') ON CONFLICT (code) DO NOTHING;
-- qui pouvait déjà affecter garde ce droit
INSERT INTO role_permissions (role_id, permission_code)
SELECT role_id, 'assignments.manage' FROM role_permissions WHERE permission_code = 'academics.manage'
UNION SELECT id, 'assignments.manage' FROM roles WHERE code = 'planificateur' AND is_system
ON CONFLICT DO NOTHING;
