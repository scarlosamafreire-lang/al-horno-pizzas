# Migración desde Contífico

Presidencia exportó de Contífico el 2026-12-29 dos archivos: `Productos.xls` (95 productos) y `Personas.xls` (1.538 personas). El plan de Contífico de Al Horno es de facturación básica, sin API.

## Productos: ya están en el sistema

- `scripts/contifico/convertir-productos.py` genera `scripts/datos/contifico-productos.json`, que es la lista de precios del negocio y no contiene datos personales.
- **Precios:** si no coinciden con la carta impresa, **vale Contífico** (decisión de Presidencia).
- `scripts/cargar-carta-demo.ts` carga en la demo:
  - las 13 pizzas en 4 tamaños y el ingrediente adicional por tamaño;
  - 31 bebidas, cada una con su insumo para controlar existencias;
  - lasaña y los dos panes de ajo;
  - las cajas que se cobran aparte y el domicilio, que no descuentan inventario.
- El código de Contífico queda en el **código auxiliar** de cada producto. Las pizzas tenían en Contífico un código por tamaño; aquí son un solo producto con 4 tamaños.
- **Recetas y costos:** son de demostración. Las fórmulas reales las define la propietaria con cocina.

## Personas: preparadas, **no** cargadas

Contienen datos personales reales (cédulas, teléfonos, correos), así que no van a GitHub ni a la demo. Se cargan solo en el sistema definitivo, con datos reales y un alojamiento autorizado.

1. Convertir el Excel de Contífico, en un equipo de confianza:

   ```bash
   pip install -r scripts/contifico/requirements.txt
   python3 scripts/contifico/convertir-personas.py Personas.xls datos-reales/personas-contifico.csv
   ```

2. En el sistema definitivo, entrar en **Carga de datos → Personas**, subir el CSV, revisar la vista previa y confirmar. La confirmación pide la contraseña otra vez.

**Resultado de la vista previa del 2026-12-29** (con el importador real, sin guardar nada):

| Concepto | Cantidad |
|---|---|
| Personas que se crean | 1.536 |
| Filas rechazadas | 2: el «consumidor final» y una persona sin nombre |
| Identificaciones «por revisar» (no pasan el dígito verificador) | 117 |
| Teléfonos omitidos | 520: 518 compartidos por varias personas y 2 con formato inválido |
| Correos omitidos | 466 de relleno (6 direcciones repetidas en 3 o más personas) y 12 con formato inválido |
| RUC adicionales omitidos | 14 (no válidos) |

**Reglas de la carga:**
- Una persona que ya existe (misma identificación) solo se **completa**: no se borra nada.
- Una identificación «por revisar» se corrige en **Clientes → Editar**. Hasta corregirla no se puede facturar a esa persona.
- Los 2 proveedores y el empleado o vendedor de Contífico entran como personas con esas marcas. Los proveedores con los que se compra se gestionan en **Compras**.
