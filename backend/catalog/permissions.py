from rest_framework import permissions


def is_store_manager(user):
    """Profe group, staff or superuser: the only users who manage the catalog."""
    return bool(
        user
        and user.is_authenticated
        and (user.is_superuser or user.is_staff or user.groups.filter(name='profe').exists())
    )


class CatalogPermission(permissions.BasePermission):
    """
    Catalog policy:
    - Everyone (including anonymous buyers): read only.
    - Profe / staff / superuser: create, update and delete.
    Anonymous writes get 401; authenticated buyers (and the agent) get 403.
    """

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return is_store_manager(request.user)
