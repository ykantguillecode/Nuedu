//! Proveedor de búsqueda por D-Bus (KRunner y GNOME).

/// `true` si el proceso arrancó como servicio de búsqueda y ya terminó: no abrir la app.
pub(crate) fn atender() -> bool {
    false
}
