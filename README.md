# Punto-de-venta · PK Manager

Punto de venta interno de Pollos Karen. El sitio presenta el PIN al abrir y guarda las operaciones en un Sheet privado a través de Apps Script.

## Conectar Google Sheets

1. Crear un Google Sheet privado y abrir Extensiones → Apps Script. Incorporar `apps-script/Code.gs` y `apps-script/Catalog.gs`. El catálogo se genera con `npm run build`.
2. En las propiedades del proyecto configurar `SHEET_ID`, `API_KEY` (valor aleatorio de al menos 32 caracteres), `ADMIN_PIN` y `STAFF_PIN` (seis dígitos diferentes). Ejecutar `setup` como propietario. El proceso crea las pestañas y reemplaza los PIN de configuración por sus verificadores.
3. Implementar como aplicación web, ejecutada como el propietario. El endpoint debe poder recibir las llamadas del servidor de Sites. Todas las llamadas necesitan la clave de integración.
4. Configurar `APPS_SCRIPT_URL` y `APPS_SCRIPT_KEY` en el entorno de Sites y probar ambos PIN, apertura de caja, comanda, cobro, cierre y reimpresión.

El formato de impresión usa 80 mm. La tablet Android usa el diálogo de impresión. Probá el servicio o controlador específico de la impresora con el modelo físico.
