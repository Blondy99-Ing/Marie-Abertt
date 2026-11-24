"""Droits locaux : rôle, permission, sous-arbre."""
from __future__ import annotations

from django.db import connections

from control.errors import Problem
from control.tenancy import current


def rows(sql: str, params=None) -> list[dict]:
    with connections[current().alias].cursor() as cur:
        cur.execute(sql, params)
        names = [c[0] for c in cur.description]
        return [dict(zip(names, r)) for r in cur.fetchall()]


ASSIGNED = """
  SELECT a.scope_node_id, a.role_id, n.is_root FROM user_role_assignments a JOIN organization_nodes n ON n.id = a.scope_node_id
  WHERE a.global_user_id = %(u)s AND a.valid_from <= now() AND (a.valid_until IS NULL OR a.valid_until > now())"""
SUBTREE = """
  SELECT id FROM organization_nodes WHERE id = ANY(%(s)s)
  UNION SELECT n.id FROM organization_nodes n JOIN t ON n.parent_id = t.id"""


class Access:
    """Droits d'un utilisateur, relus à chaque requête."""

    def __init__(self, user_id):
        self.user_id = user_id
        self._cache: dict = {}

    def permissions(self) -> list[dict]:
        return rows(f"SELECT DISTINCT a.scope_node_id, p.permission_code, a.is_root FROM ({ASSIGNED}) a JOIN role_permissions p USING (role_id)", {"u": self.user_id})

    def nodes(self, perm: str) -> set | None | bool:
        """None = tout le client, False = aucun droit, sinon l'ensemble des nœuds autorisés."""
        if perm not in self._cache:
            got = rows(f"SELECT DISTINCT a.scope_node_id, a.is_root FROM ({ASSIGNED}) a JOIN role_permissions p USING (role_id) WHERE p.permission_code = %(p)s", {"u": self.user_id, "p": perm})
            if not got:
                self._cache[perm] = False
            elif any(g["is_root"] for g in got):
                self._cache[perm] = None
            else:
                self._cache[perm] = {r["id"] for r in rows(f"WITH RECURSIVE t AS ({SUBTREE}) SELECT id FROM t", {"s": [g["scope_node_id"] for g in got]})}
        return self._cache[perm]

    def has(self, perm: str, node=None) -> bool:
        n = self.nodes(perm)
        return n is None or (n is not False and node is not None and node in n)

    def require(self, perm: str, node=None) -> None:
        """node=None exige le droit sur tout le client."""
        if not self.has(perm, node):
            raise Problem(403, "forbidden", "Droit insuffisant sur ce périmètre.")

    def require_any(self, *perms: str) -> None:
        if all(self.nodes(p) is False for p in perms):
            raise Problem(403, "forbidden", "Droit insuffisant.")

    def has_role(self, role_id, node) -> bool:
        """Rôle détenu sur le nœud ou l'un de ses ancêtres."""
        return bool(rows(f"""WITH RECURSIVE up AS (SELECT id, parent_id FROM organization_nodes WHERE id = %(n)s UNION SELECT n.id, n.parent_id FROM organization_nodes n JOIN up ON n.id = up.parent_id)
            SELECT 1 FROM ({ASSIGNED}) a JOIN up ON up.id = a.scope_node_id WHERE a.role_id = %(r)s LIMIT 1""", {"u": self.user_id, "n": node, "r": role_id}))
