# Repaso test

Aplicación web para repasar teoría con preguntas tipo test. Se instala en el móvil, funciona sin conexión y lee las preguntas de una hoja de cálculo de Google.

## 1. La hoja de Google

La primera fila debe tener estos nombres de columna:

| Columna | Qué se escribe | ¿Obligatoria? |
|---|---|---|
| `id` | Un código único por pregunta, por ejemplo `T1-01`. No lo cambies después: con él se recuerdan los fallos. | Recomendada |
| `tema` | El nombre del tema, siempre escrito igual. | Sí |
| `pregunta` | El enunciado. | Sí |
| `opcion_a` | Primera opción. | Sí |
| `opcion_b` | Segunda opción. | Sí |
| `opcion_c` | Tercera opción. | No |
| `opcion_d` | Cuarta opción. | No |
| `correcta` | Solo la letra: `a`, `b`, `c` o `d`. | Sí |
| `explicacion` | Por qué es la correcta. | No |

Las fórmulas se escriben en LaTeX entre signos de dólar: `$\beta_1(K)=2$`. Para escribir un dólar normal, pon `\$`.

### Crearla con las preguntas de ejemplo

1. Crea una hoja vacía en [sheets.new](https://sheets.new).
2. Ve a **Archivo > Importar > Subir** y elige `preguntas_ejemplo.csv`.
3. Elige **Reemplazar hoja de cálculo**, desmarca la opción de convertir texto en números y fechas, e importa.

### Obtener el enlace

1. Pulsa **Compartir**.
2. En «Acceso general», elige **Cualquier persona con el enlace**, con permiso de **Lector**.
3. Pulsa **Copiar enlace**. Ese es el enlace que se pega en la app.

Si el archivo tiene varias pestañas, abre la de las preguntas y copia la dirección del navegador, que termina en `gid=…`. Quien tenga el enlace podrá ver la hoja, así que no guardes en ella datos privados.

Alternativa: **Archivo > Compartir > Publicar en la web**, eligiendo la pestaña y el formato CSV. La app también acepta ese enlace, pero Google avisa de que los cambios pueden tardar unos minutos.

## 2. Subirla a GitHub Pages

1. En GitHub, pulsa **+ > New repository**. Ponle un nombre, por ejemplo `repaso-test`, elige **Public** y créalo.
2. En el repositorio vacío, pulsa **uploading an existing file**. Arrastra todos los archivos de esta carpeta, sueltos y no dentro de una carpeta ni en el ZIP. Pulsa **Commit changes**.
3. Ve a **Settings > Pages**. En «Build and deployment» elige **Deploy from a branch**, la rama **main**, la carpeta **/ (root)** y pulsa **Save**.
4. Tu app estará en `https://TU-USUARIO.github.io/repaso-test/`. Puede tardar hasta 10 minutos.

## 3. Instalarla en el móvil

- **Android (Chrome):** abre la dirección, menú de los tres puntos y **Añadir a pantalla de inicio** o **Instalar aplicación**.
- **iPhone (Safari):** abre la dirección, botón **Compartir** y **Añadir a pantalla de inicio**.

Después abre la app desde su icono, entra en **Ajustes** y pega el enlace de tu hoja. En iPhone hazlo desde el icono y no desde Safari, porque cada uno guarda sus datos por separado.

Para no tener que pegarlo, escribe el enlace en `HOJA_POR_DEFECTO`, al principio de `app.js`. Ten en cuenta que el repositorio es público y el enlace quedará a la vista.

## Cómo funciona

- **Preguntas:** se actualizan cada vez que abres la app con conexión. Sin conexión se usa la última copia.
- **Filas con errores:** se saltan, y Ajustes indica qué fila falla y por qué.
- **Falladas:** entran las que respondes mal y las que se quedan sin tiempo en el modo por pregunta. Las que dejas en blanco no entran. Solo salen al acertarlas en «Repasar falladas».
- **Nota:** aciertos entre preguntas, sobre 10. Los fallos no restan y las que dejas en blanco cuentan como no acertadas. En modo infinito solo cuentan las respondidas.
- **Test a medias:** si cierras la app, puedes continuarlo después.
- **Historial de respuestas:** en Ajustes puedes descargar un CSV con cada respuesta: fecha, tema, pregunta, opciones, la que marcaste, el resultado (`acierto`, `fallo`, `sin tiempo`, `en blanco`) y los segundos. Las filas `fallo anterior` son fallos de antes de existir el historial, sin fecha ni opción marcada.
- **Los datos están solo en el teléfono:** si borras los datos del navegador o desinstalas la app, se pierden las falladas y el historial.
- **Cambios en el código:** aparecen la segunda vez que abres la app con conexión. Si añades archivos nuevos, inclúyelos en la lista de `sw.js`.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html`, `styles.css`, `app.js` | La aplicación |
| `manifest.json`, `sw.js` | Instalación y uso sin conexión |
| `preguntas_ejemplo.csv` | Las 70 preguntas de ejemplo y plantilla de la hoja |
| `katex.min.js`, `katex.min.css` | [KaTeX](https://katex.org) (licencia MIT), dibuja las fórmulas |
| `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | Iconos |
