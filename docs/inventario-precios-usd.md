# Precios de venta en USD

En Inventario, abrir una ficha y entrar en **Costos y precio**. La ficha puede conservar **Precio fijo en ARS** o usar **Precio base en USD**. El costo en USD es un dato separado del precio de venta.

Para usar USD, cargar el precio base y el dólar en pesos. **Consultar blue venta** obtiene el valor de venta de DolarAPI; se puede editar. Si la consulta falla, se permite ingresar el valor manualmente. La hora mostrada corresponde a la consulta, no a la publicación de la cotización por el proveedor.

**Convertir precio actual a USD** divide el precio actual en ARS por el dólar elegido. Define una referencia inicial actual; no reconstruye el dólar de una venta o compra anterior. La pantalla permite revisar y redondear el precio en pesos antes de guardar.

## Actualizar cuando cambia el dólar

Seleccionar las prendas y pulsar **Actualizar precios ARS**. Sin selección, se usan los resultados del filtro actual. Solo cambian los productos que tienen base USD. La ventana muestra cantidad, base USD, ARS actual y nuevo ARS, con la cotización editable y redondeo a peso entero, 100, 500 o 1.000 pesos. El redondeo es al múltiplo más cercano.

**Confirmar actualización** guarda los nuevos precios y el dólar utilizado. Cancelar no modifica nada. No se actualizan precios al abrir el inventario o consultar el dólar. La fórmula siempre parte de USD × dólar; repetir un valor no genera aumentos acumulativos.

Las fichas anteriores permanecen con su precio fijo ARS hasta activar USD explícitamente. Las ventas fechadas conservan el precio y costo registrados. Las estimaciones basadas en precios actuales sí reflejan el precio nuevo. Guardar inventario no publica precios en Tiendanube.

La edición masiva de precios y la importación de cotizaciones conservan el precio de venta de productos con base USD. Las cotizaciones pueden actualizar sus costos. Para cambiar el valor base USD, editar la ficha.

## Fotos

La lectura privada de fotos admite enlaces heredados HTTP y sin protocolo convirtiéndolos a HTTPS cuando el formato es válido, sin modificar el original guardado. El servidor redirige al proveedor; no descarga URLs arbitrarias. Si falla la generación de una miniatura, devuelve el original. El listado identifica el fallo y ofrece **Reintentar**, con política `no-referrer`.

Una URL vencida, un archivo eliminado o un proveedor que ya no sirve una imagen puede requerir reemplazar la foto. La corrección no recupera archivos que desaparecieron del origen. Se conservan las validaciones de formatos y tamaño de las fotos.

## Persistencia, seguridad y verificación

La migración agrega cinco columnas nullable a `inventory_items`. `precio_venta_ars` sigue siendo el valor efectivo; `precio_venta_usd` nulo indica ARS fijo. La actualización por lote usa `POST /api/inventario/precios-usd`, requiere sesión administrativa y origen propio, valida hasta 500 IDs únicos y recalcula en el servidor.

La selección se confirma con la revisión `xmin` de cada ficha. El lote bloquea las filas y se aplica completo o se rechaza si hubo cambios. El editor también envía su revisión para impedir que una ficha antigua revierta una actualización. Los conflictos conservan los cambios del editor y piden revisar la ficha actual.

### Evidencia TDD — 24/11/2026

- RED precios: la prueba nueva referenció el módulo de precios ausente y falló por esa implementación faltante. GREEN: tres pruebas unitarias para cálculo, referencia inicial, redondeo, límites, selección y validación; cobertura del módulo de precios: 100% de líneas, 98,28% de ramas.
- RED fotos: reproducción de HTTP guardado con respuesta 404 y fallo de generación de miniatura. GREEN: tres pruebas nuevas para enlaces heredados, restricciones, original y miniatura.
- 30 pruebas unitarias y de servicios relacionadas aprobadas, incluidas las seis anteriores y regresiones de filtros, pesos, normalización, catálogo y envío de fotos.
- Cuatro pruebas de integración aprobadas con PostgreSQL temporal: migración antigua, precios USD, historial, conflictos, protección frente a otros flujos y medios privados. En Windows se ejecutaron fuera del entorno restringido porque este bloqueaba el cierre del PostgreSQL temporal.
- Navegador con app real, sesión y base temporal en 1365 y 390 px: consulta blue simulada, conversión inicial, edición, guardado, cancelación, cotización fallida, conflicto y actualización a ARS. Sin cambios de stock/costos y sin escrituras a Tiendanube.
- Navegador aislado de miniaturas: error visible, recuperación al reintentar, cambio de fuente y ausencia de Referer.
- Compilación de producción aprobada; TypeScript aprobado. Lint de siete archivos nuevos con las reglas Next/TypeScript instaladas, sin errores. El repositorio no contiene una configuración general de ESLint.

El compilador Next.js 16.4.2 emitió un aviso de vulnerabilidad conocida de esa dependencia. Una ejecución se detuvo al mostrar el aviso; el reintento final terminó con código 0. No se actualizaron dependencias en esta tarea ni se investigó el aviso como auditoría independiente.

No se consultaron cotizaciones comerciales actuales ni se modificaron datos del negocio para estas verificaciones. La prueba de blue utiliza un valor sintético. Estos resultados corresponden a la validación local previa a publicación; no verifican las imágenes reales afectadas en producción.

Los checkpoints Git no se crearon: el workflow de orquestación reserva los commits para confirmación final y el checkout contiene trabajo previo de otras tareas. La evidencia RED/GREEN se conserva aquí y en las pruebas.
