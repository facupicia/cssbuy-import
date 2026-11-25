# Pedidos similares separados en cotizaciones

La calculadora identifica un pedido CSSBuy por su número (`oid`). Dos pedidos distintos pueden compartir nombre y enlace de compra porque pertenecen al mismo modelo: se agregan en filas separadas y conservan sus cantidades, costos y pesos. Importar nuevamente el mismo número de pedido no agrega otra fila. Solo cuando falta el número se conserva la comparación por enlace contra otras filas sin número.

Se aplica el mismo criterio al botón **Agregar**, al indicador **Agregado** y a **Importar visibles**. No se modifican cotizaciones guardadas automáticamente: los productos que antes quedaron fuera deben incorporarse desde sus pedidos.

## Evidencia de regresión — 24/11/2026

- RED: `node tests/calculator-order-identity-ui.mjs` falló antes del cambio con `un pedido distinto no debe marcarse agregado por compartir enlace`, esperado 0 frente a 1. La segunda variante quedaba bloqueada después de agregar la primera.
- GREEN: el mismo flujo aprobó en 1365 y 390 px sobre la app real, con sesión y PostgreSQL temporales. Pedidos y tasas simulados; guardado interceptado y payload verificado, sin escrituras de cotizaciones reales.
- Cobertura funcional: agregado individual, filas independientes, eliminación/reincorporación por lote, no duplicación del mismo pedido, edición independiente e IDs, cantidades, precios y pesos separados al guardar.
- Siete pruebas relacionadas de estados CSSBuy y pesos aprobadas. Compilación y TypeScript aprobados. La página tiene 29 avisos/errores previos de lint; el cambio no agregó nuevos según comparación con `origin/main`.
- Revisión independiente sin hallazgos accionables. No cambian autenticación, consultas de base de datos ni llamadas externas.

La corrección se limita a la comparación de identidad en `src/app/page.tsx`. El compilador mantuvo el aviso de seguridad de Next.js ya documentado en la tarea anterior; no se cambiaron dependencias. Se conserva evidencia RED/GREEN en esta nota en lugar de crear commits intermedios sobre el checkout con trabajo ajeno.
