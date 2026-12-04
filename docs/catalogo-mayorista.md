# Catálogo mayorista

El panel incorpora `/mayorista` para preparar un catálogo de fotos y videos sin precios. El cliente abre el link `/catalogo/<identificador>` sin crear una cuenta.

## Uso

1. Abrir **Catálogo** en la navegación del panel.
2. Elegir **Traer del inventario**, seleccionar productos con fotos y confirmar. También se puede crear un **Nuevo modelo** y cargar material desde el celular o la computadora.
3. Revisar nombre y categoría. La categoría es opcional y permite filtrar el catálogo público.
4. Subir fotos y videos. **Usar de portada** cambia el primer archivo. Activar **Mostrar en el catálogo** para cada modelo elegido.
5. Comprobar **Vista previa**, activar el link y usar **Copiar link**. El enlace se conserva al agregar modelos y material.

El catálogo no entrega precios, costos, stock, proveedores, notas internas ni datos de clientes. El cliente puede buscar, filtrar por categoría y abrir la galería; incluye botones, teclado y deslizamiento en fotos. Los videos tienen controles y no reproducen automáticamente.

**Pausar link** desactiva el catálogo y sus archivos por ese acceso. Ocultar o eliminar un modelo también retira su material del acceso del catálogo. Una persona que ya descargó un archivo conserva su copia. El link permite acceso a cualquiera que lo tenga; no es una invitación personal ni una contraseña.

## Fotos e inventario

Traer del inventario copia únicamente nombre, categoría y fuentes de fotos como una instantánea independiente. No cambia el inventario y no se sincronizan precios ni disponibilidad. Las ediciones posteriores del inventario no reemplazan automáticamente esa copia. Los productos repetidos por talle se pueden revisar y eliminar del catálogo antes de compartirlo.

Las fotos externas conservan el enlace al proveedor, sin descargar URLs arbitrarias desde el servidor. Su disponibilidad depende del origen. Las fotos subidas al catálogo se validan y guardan en PostgreSQL; se ajustan de tamaño conservando la proporción. No se agregan archivos de demostración a producción.

## Límites y almacenamiento

- Hasta 500 modelos; importación de hasta 30 productos a la vez.
- Hasta 30 archivos por modelo.
- Fotos JPG, PNG o WebP hasta 20 MB de entrada. El navegador comprime a 1600 px y hasta 700.000 caracteres antes del envío; el servidor verifica la imagen con Sharp. HEIC requiere exportación a JPG.
- Videos MP4, MOV, M4V o WebM hasta 100 MB, 3 minutos y resolución de entrada máxima 4K. Se convierten a MP4 compatible con celulares mediante el procesador existente, con subida por partes y reintento.
- Videos y portadas en el volumen existente `data/store-videos`; no se requiere vincular Tiendanube para subirlos al catálogo. El contenedor ya instala FFmpeg. En desarrollo local se pueden indicar `FFMPEG_PATH` y `FFPROBE_PATH`.
- Eliminar un archivo retira la referencia del catálogo. No borra automáticamente archivos del volumen compartido de videos.

## Acceso y persistencia

La administración y sus archivos requieren la sesión de administrador. Las escrituras verifican origen, tamaño, IDs y versión; una pestaña desactualizada recibe 409 para evitar sobrescrituras. Los datos se guardan en tablas aditivas `plug_catalogs`, `plug_catalog_models`, `plug_catalog_media` y `plug_catalog_limits`, con migración serializada.

El identificador del link es aleatorio de 192 bits. Las páginas y archivos del catálogo comprueban estado y visibilidad y envían `no-store`, `noindex` y `no-referrer`. La página pública no inicia ni refresca sesiones del panel. La vista previa usa archivos privados y funciona aun con el link pausado.

## Verificación

`tsx --test tests/wholesale.test.ts tests/wholesale.integration.test.ts` usa una base temporal para probar autorización, origen, aislamiento de catálogos, importación, copia de fotos, validación, portadas, concurrencia, campos públicos, pausa, ocultación y rangos de video.

`node tests/wholesale-ui.mjs` usa la app compilada, una cuenta temporal y productos sintéticos para comprobar importación, carga de fotos, portada, nombre/categoría, visibilidad, activación, galería, teclado, búsqueda, filtros, eliminación y acceso sin sesión en 1440, 390 y 320 px. Si se indican las rutas de FFmpeg/FFprobe, genera un clip de un segundo y comprueba subida, conversión y reproducción real. Las capturas de prueba quedan en `.impeccable/review/`.

Estas pruebas no cargan el catálogo real ni acreditan que el servidor productivo ya tenga la función. La publicación del código y la selección de los modelos comerciales son pasos independientes.
