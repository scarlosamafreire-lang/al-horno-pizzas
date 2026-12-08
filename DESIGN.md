# AL HORNO — FUEGO & MASA · sistema visual (PROVISIONAL)

Estado: **propuesta para revisión de Presidencia y de la propietaria.** No está aprobada. Las pruebas automáticas que pasan no equivalen a una aprobación de diseño (AHP-003). La identidad es provisional hasta recibir el logo y la marca del cliente.

## 1. Tablero de referencias (solo inspiración: sin copiar marcas, textos, imágenes ni código)

| Referencia | Qué se observó | Qué se tomó como idea | Qué NO se tomó |
|---|---|---|---|
| [alagappan567/restaurant-premium](https://github.com/alagappan567/restaurant-premium): README, HOW-WE-MADE, PROMPTS, PSEUDOCODE y capturas | Titulares condensados muy grandes. En «Set your own table», una comanda lateral con borde perforado y total destacado. Filas de producto con imagen circular y botón «+». Recomendaciones de rendimiento: carga diferida, sin difuminados por cuadro, fuentes mínimas. | La bandeja del POS como **comanda perforada** con el total en cifra grande. Productos con **ilustración circular**. Disciplina de rendimiento: sin vídeo, sin canvas y dos familias tipográficas autoalojadas. | Marca «The Wok», paleta carmesí y amarillo, fotos, vídeos, cinta animada, libro 3D y mesa giratoria. El código fuente es privado y no se tuvo. |
| [alagappan567/cafe-3d-scroll](https://github.com/alagappan567/cafe-3d-scroll) | Sitio Next.js con lienzos de desplazamiento, precargador y galerías expandibles | Nada visual. Se confirmó que el 3D por desplazamiento **no aplica** a un POS operativo, por tiempo de respuesta, batería de tabletas y accesibilidad. | Todo el código: el repositorio no declara licencia. |
| [alagappan567/3d-table-booking](https://github.com/alagappan567/3d-table-booking): README, cómo se hizo, créditos | Escena Three.js con modos de luz y una «hoja» de reserva de dos paneles | La idea de **estados visuales discretos** (día, atardecer, noche). Aquí se traduce en estaciones discretas del Tracker que cambian solo con un estado real. | Three.js, modelos glTF, HDR y post-procesado: el coste es desproporcionado para el caso. |

**Licencias.** Ninguno de los tres repositorios trae archivo LICENSE ni campo `license` (comprobado el 08-12-2026). Por eso **todos los derechos quedan reservados** a su autor, y de ellos se tomaron solo ideas generales, no expresión protegida. No se usó ninguna marca de Dinamyca ni de Beauty Shop.

## 2. Herramientas evaluadas

| Herramienta | Licencia | Decisión | Motivo |
|---|---|---|---|
| CSS + SVG propios | — | **Usada** | Cubre toda la necesidad: ilustraciones generadas, iconos y estados. Sin peso extra. |
| GSAP | Licencia propia de GreenSock («no charge»), no OSI | No usada | Solo hay un momento de movimiento, al pasar sobre una pizza del POS, y CSS basta. Se evita además una licencia no estándar. |
| Lenis (desplazamiento suave) | MIT | No usada | En un POS y un KDS el desplazamiento suave estorba: retrasa la respuesta al tacto y molesta a quien usa `prefers-reduced-motion`. |
| Three.js | MIT | No usada | El 3D no aporta a la operación y penaliza LCP y batería. |
| 21st.dev / Magic UI | Magic UI: MIT. 21st.dev: la licencia varía según el autor de cada componente. | No usados | Generan estética «plantilla SaaS» genérica. Los componentes propios ya cubren accesibilidad y bloqueo de doble toque. |
| `@fontsource-variable/big-shoulders-display` 5.3.1 | **OFL-1.1** | **Usada** | Titulares condensados de rótulo, con cifras de ancho uniforme para KDS y totales. |
| `@fontsource-variable/public-sans` 5.3.1 | **OFL-1.1** | **Usada** | Sans muy legible, con cifras tabulares (`tnum`). |

No se contrató ni se registró ningún servicio. Las fuentes se sirven desde el propio servidor, así que la CSP (`font-src 'self'`) no cambia y no hay peticiones a terceros.

## 3. Tokens

### Color: paleta de la directiva ajustada a WCAG AA

Contrastes calculados con la fórmula de luminancia relativa de WCAG 2.x.

| Token | Hex | Uso | Contraste (sobre harina #F7F1E7) |
|---|---|---|---|
| `carbon` | #211D19 | Texto principal, riel de navegación, superficies oscuras | 14.9:1 |
| `harina` | #F7F1E7 | Fondo general | — |
| `papel` / `hueso` | #FFFCF7 | Tarjetas, comandas, diálogos | — |
| `tomate` | #A52D25 | **Acción principal** y error (este último siempre con icono y palabra) | 6.2:1; texto blanco encima 7.0:1 |
| `brasa-viva` | #D95A28 | **Solo relleno o gráfico**: calor, cronómetro, estación actual, barras | 3.4:1, **no apto para texto**. Con carbón encima: 4.3:1, solo para texto grande o en negrita. |
| `brasa` | #A8401A | Variante de brasa **apta para texto**; botón «Al horno» con texto blanco | 5.5:1; blanco encima 6.2:1 |
| `albahaca` | #315A43 | «Listo», correcto, tramo recorrido | 7.0:1; blanco encima 7.9:1 |
| `ambar` | #8A5A0B | Pendiente o atención | 5.3:1 |
| `cielo` | #2D5873 | Informativo, en camino | 6.8:1 |
| `oregano` | #6B6259 | Texto terciario | 5.3:1 |
| `carbon-2` | #4A423B | Texto secundario | 9.6:1 |
| `linea` / `masa` | #D9CCB7 / #E4D6BF | Bordes y separadores, que no transmiten información | — |

**Ajuste respecto de la directiva.** La brasa #D95A28 no alcanza 4.5:1 como texto sobre fondos claros. Se conserva como color de relleno y gráfico, y para texto se añade una brasa más oscura, #A8401A. Los demás colores de la directiva se usan tal cual.

### Tipografía

- **Big Shoulders Display** (800): títulos de sección en mayúsculas, números de pedido, totales y cifras. Se usa en dos clases, `.condensada` para títulos y `.cifra` para números tabulares.
- **Public Sans**: todo el texto de interfaz. Los importes van en `tabular-nums`.
- Escala: título de página `clamp(2rem → 2.9rem)`; número de pedido en el KDS `3.2rem`, y `3.6rem` en alta visibilidad; total del POS `2.6rem`; cuerpo `15px`; mínimo `12px`, solo en etiquetas no esenciales.

### Forma, superficie y movimiento

- Radios por jerarquía: controles `10px`, superficies `16px`, pastillas y pestañas `999px`. La **boca del horno** (`999px 999px 18px 18px`) es la firma visual y aparece en el logo, las estaciones del Tracker y los marcadores de paso.
- **Comanda perforada** (`.ticket`): solo en lo que es un pedido (bandeja del POS, KDS, Caja y Despacho).
- **Vidrio selectivo** (`.vidrio`): solo en las barras flotantes del teléfono. Si el navegador no lo soporta, pasa a superficie opaca. Nunca se usa sobre texto denso.
- Grano de harina: una textura SVG en línea al 6 % de opacidad. Se desactiva al imprimir y con colores forzados.
- Movimiento: un único gesto, la pizza gira 24° al pasar el cursor en el POS. Fuera de eso, solo transiciones que responden a una acción del usuario. La alerta de retraso del KDS pulsa. **Todo se desactiva con `prefers-reduced-motion`.**

### Iconografía

Hay un conjunto propio en `Icono` (`src/components/ui.tsx`): trazo 1.75, esquinas redondeadas, 20×20, sin dependencias. Las modalidades tienen icono fijo en todo el sistema: bolsa = para llevar, mesa = para servir, mano = retirar, moto = domicilio.

## 4. Reglas

1. **El color nunca va solo.** Cada estado lleva palabra y forma: punto para un estado neutro, cuadrado para pendiente o atención, rombo para error. «Retrasado» se escribe; no basta con un borde rojo.
2. **Acciones por jerarquía.** Por pantalla hay como máximo una acción primaria en tomate. «Listo» va en albahaca, «Al horno» en brasa, lo secundario en papel y lo destructivo con contorno tomate.
3. **Un dato inexistente no se dibuja.** No hay proyecciones, tendencias ni barras de avance por tiempo. Un resultado con datos faltantes se escribe «Incompleto» y lista qué falta. Lo estimado se rotula «estimado».
4. **Las imágenes de producto son ilustraciones de demostración**, rotuladas como tales. Se generan a partir de los ingredientes de la descripción y se sustituyen por fotos reales cuando el negocio las entregue (`src/components/ilustracion.tsx`).
5. **Tacto primero.** Los objetivos miden 44 px como mínimo (48–56 px en el POS y el KDS), y los botones se bloquean mientras trabajan para evitar el doble toque.
6. **Foco visible** en todo: contorno carbón con halo de brasa, y contorno claro sobre el riel oscuro.
7. **Sin credenciales en pantalla.** El ingreso no muestra contraseñas, ni siquiera en desarrollo local.

## 5. Registro de decisiones

| # | Decisión | Alternativa descartada | Razón |
|---|---|---|---|
| D1 | Riel de navegación en **carbón** (antes albahaca) | Mantener verde | La albahaca pasa a significar «listo». Usarla además en la navegación diluía su significado. |
| D2 | Acción principal en **tomate** | Albahaca o brasa | El tomate es el color de marca de la directiva, con 7:1 frente a blanco. La brasa no alcanza AA con texto blanco. |
| D3 | La **brasa se divide** en `brasa-viva` (gráfico) y `brasa` (texto) | Oscurecer la brasa en todo | Así se conserva el naranja vivo en el calor y los cronómetros sin perder legibilidad. |
| D4 | Tracker con **estaciones discretas**; se quitó la brasa que crecía con el tiempo | Mantener la animación por tiempo | AHP-003 prohíbe simular avances. La estación cambia solo cuando cambia el estado en el servidor. |
| D5 | **Ilustraciones SVG generadas** en vez de fotos | Fotos de banco o generadas por IA | Coste cero, sin derechos de terceros y sin confusión con fotos reales. Se rotulan como demostración. |
| D6 | Fuentes **autoalojadas OFL** | Google Fonts por CDN | Así no se depende de terceros, no cambia la CSP, se evita rastreo y funciona sin Internet en el local. |
| D7 | KDS con **modo de alta visibilidad y pantalla completa** recordados en el dispositivo | Detección automática | La cocina decide según la distancia a su pantalla. |
| D8 | Sin GSAP, Lenis, Three.js ni kits de componentes | Adoptarlos por moda | No resuelven ninguna necesidad de la operación; ver §2. |

## 6. Pendiente de validar con personas (no automatizable)

- Lectura del KDS a 2–3 m con la luz real de la cocina y la pantalla definitiva.
- Uso del POS con una mano, con guantes y con harina en los dedos.
- Preferencia de la propietaria sobre tono, tipografía y uso del tomate como color de marca.
- Sustituir las ilustraciones por fotografías propias del negocio, si las hay.
