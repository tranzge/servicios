# BABY SUSHI — menú digital

Sitio estático mobile-first con menú por categorías, buscador, ficha de producto, carrito y pedido prearmado por WhatsApp. No usa framework ni necesita base de datos para funcionar.

## Cómo abrirla

1. Descomprime la carpeta.
2. Abre `index.html` en un navegador moderno. La conexión a internet permite cargar las fotos de ejemplo y la tipografía remota.
3. Antes de publicarla, personaliza `config.js` y `menu.js`.

Algunos navegadores pueden limitar ciertas funciones cuando se abre un HTML directamente desde disco. Para probarla como sitio local, entra a la carpeta desde una terminal y ejecuta `python -m http.server 8000`; después abre `http://localhost:8000`. Este paso es opcional y no requiere instalar dependencias. Para comandos Linux, confirma primero si trabajas en tu laptop o en tu servidor.

## Personalizar el negocio: `config.js`

- `name`, `subtitle`: marca.
- `heroTitle`: dos partes separadas por `|`; la segunda se muestra en cursiva.
- `heroDescription`, `heroImage`, `heroImageAlt`, `heroImageCaption`: portada. La portada queda sin foto hasta agregar una fotografía real.
- `accentColor`: color principal en hexadecimal.
- `whatsapp`: número internacional solo con dígitos. En México normalmente comienza con `52`. Sustituye el número ficticio antes de publicar.
- `phoneDisplay`, `address`, `mapUrl`, `businessDescription`, `hours`: contacto y operación.
- `showDemoNotice`: déjalo en `true` durante pruebas; usa `false` cuando hayas sustituido todos los datos de demostración.

## Administrar productos desde el editor

Abre `editor.html`, desplázate hasta **Productos** y edita cada artículo. Además del nombre, precio, categoría y fotografía, ahora puedes configurar las opciones por producto sin escribir JSON ni tocar código. El botón **Añadir grupo** permite crear preguntas como “Preparación”, “Extras”, “Quitar ingredientes”, “Tamaño”, “Proteína”, “Hielo” o “Tipo de salsa”.

En cada grupo define si el cliente debe responder, si puede elegir una sola opción o varias, y la lista de opciones. Cada opción se escribe en una línea con el formato `Nombre de la opción | costo adicional`. Ejemplo:

```text
Empanizado | 0
Sin empanizar | 0
Queso crema extra | 15
Tampico extra | 20
```

El cargo adicional se suma al precio base cuando el cliente elige esa opción. Usa `0` si no cambia el precio; se admiten importes negativos para descuentos. Para quitar ingredientes, configura opciones como `Sin pepino | 0` dentro de un grupo de selección múltiple. Las bebidas pueden tener grupos de tamaño, hielo o sabor. Si un producto no necesita variantes, no agregues grupos. Activa **Permitir instrucciones especiales** para que el cliente pueda escribir algo adicional, por ejemplo “salsa aparte”.

El editor añade y exporta estas opciones al archivo `menu.js`. Para personalización directa en código, cada producto en `MENU_PRODUCTS` tiene estos campos:

- `id`: identificador único, sin repetir.
- `name`: nombre del producto.
- `category`: debe coincidir con una categoría de `MENU_CATEGORIES`.
- `price`: precio base en pesos mexicanos, sin símbolo.
- `description`: texto breve.
- `image`, `imageAlt`: URL pública de la imagen y descripción accesible.
- `featured`: `true` para que salga en Favoritos.
- `badge`: etiqueta opcional.
- `available`: `false` para ocultarlo temporalmente del menú.
- `allowNotes`: `true` para permitir instrucciones especiales.
- `options`: grupos opcionales o requeridos, cada uno con `label`, `required`, `multiple` y `choices`. Cada opción incluye `name` y `extra`.

Para agregar una categoría, añádela a `MENU_CATEGORIES` y asigna ese mismo nombre a los productos que pertenezcan a ella. Para quitar una categoría, primero cambia o elimina sus productos.

## Qué hace y qué no hace

- El carrito vive en la memoria de esa pestaña; al recargar se reinicia. Antes de enviar, el cliente llena nombre, modalidad (recoger/domicilio), dirección condicional, forma de pago e indicaciones generales.
- El botón de WhatsApp prepara un texto con los artículos, las selecciones de cada grupo, los extras, las notas y el subtotal estimado. La persona debe enviarlo desde WhatsApp. El restaurante confirma disponibilidad, entrega y total final.
- Las opciones con costo adicional se suman al precio base y las opciones con costo negativo lo reducen. El catálogo muestra “Desde” cuando un producto tiene opciones que modifican el precio.
- El indicador de pedidos preparados para WhatsApp es un contador local del navegador/dispositivo; no representa pedidos confirmados y no se sincroniza con el propietario. No incluye panel remoto conectado a internet, almacenamiento de pedidos, pagos en línea, inventario sincronizado, sistema de reparto, inicio de sesión ni conexión con un punto de venta. Sí incluye un editor local que exporta archivos, pero no publica cambios automáticamente.
- El catálogo incluye 39 productos transcritos del menú de BABY SUSHI. No se usan fotografías de stock: las imágenes quedan como espacios reservados hasta recibir fotos reales de los platillos. Dirección, teléfono, WhatsApp, fotografías y horarios siguen pendientes de confirmar. Cuando se configura `hours` en `config.js`, la app muestra estado abierto/cerrado y advierte en el texto del pedido si el envío se intenta fuera del horario.

## Checklist antes de publicar

1. Sustituir los datos en `config.js` y cambiar el número de WhatsApp ficticio.
2. Confirmar con el negocio nombres, precios y descripciones; agregar fotografías reales en `menu.js`.
3. Confirmar dirección, horarios y enlaces con el propietario.
4. Probar búsquedas, categorías, opciones, cantidades y pedido por WhatsApp en celular.
5. Revisar que las fotos tengan permiso de uso y que carguen rápido.
6. Probar opciones obligatorias/opcionales, selecciones múltiples, costos extra, bebidas por tamaño, notas especiales y el mensaje final de WhatsApp.
7. Publicar por HTTPS y configurar dominio, metadatos y analítica si el servicio lo requiere.

## Criterios aplicados al menú BABY SUSHI

- Los Baby Combos, Mini Combo, Pareja Baby y Baby Six se muestran con precio cerrado; no se les agregan toppings automáticamente.
- Los toppings de $15 se ofrecen como extras únicamente al pedir Baby Bombas clásicas o Kattani clásica. La regla para extras dentro de combos queda pendiente de confirmación del negocio.
- Combobonless pide elegir entre 1 Kattani o 4 piezas de Baby Bombas.
- Las combinaciones Baby Fat, Baby Fit, TNT y demás aparecen como productos preparados con su precio propio; sus ingredientes incluidos no vuelven a cobrarse como extras.
- No se han inventado fotografías. Los espacios visuales se reemplazan al cargar imágenes auténticas.

## Editor visual (más sencillo)

Abre `editor.html` en el navegador para editar los datos del negocio y los productos mediante formularios. Los cambios se guardan localmente en ese navegador. Usa **Descargar config.js** y **Descargar menu.js** y reemplaza esos archivos dentro del sitio publicado.

El editor no está conectado al alojamiento ni al sitio en producción, no es un panel multiusuario y no publica cambios directamente. Para actualizar desde cualquier lugar sin descargar archivos, sería necesario desarrollar y alojar un panel privado conectado a una base de datos.

## Fases aplicadas en esta versión

- **Fase 1 — Pedido completo:** nombre, recoger/domicilio, dirección condicional, métodos de pago configurables e indicaciones generales integrados en el checkout de WhatsApp.
- **Fase 2 — Experiencia app:** buscador, categorías, personalización, carrito y navegación móvil conservados en una interfaz mobile-first.
- **Fase 3 — Operación:** estado horario basado en `hours`; sin horario configurado se muestra “Horario por confirmar”. Se mantiene aviso de demo y placeholders para fotos.
- **Fase 4 — Producto vendible:** configuración por `config.js`/`menu.js`, README y contador local de intentos de abrir WhatsApp. El contador es solo de ese navegador y no equivale a pedidos recibidos ni ventas.

### Configurar horarios
`hours` usa objetos con `day` (0 domingo a 6 sábado), `open` y `close` en formato 24 horas. Ejemplo: `{ day: 1, open: "12:00", close: "22:00" }`. Dejarlo vacío mantiene el estado como “Horario por confirmar”.
### Configurar pagos
`paymentMethods` define las opciones que aparecerán en el checkout.
