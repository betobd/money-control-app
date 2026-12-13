# Política de privacidad — Money Control

**Última actualización:** 12 de diciembre de 2026

Money Control es una app de finanzas personales que funciona por completo en tu
dispositivo. Esta política explica qué hace con tu información. En resumen: tus
registros financieros nunca salen de tu teléfono y no hay ninguna cuenta que crear.

Contacto: `CORREO_DE_CONTACTO` *(reemplazar antes de publicar)*

## Qué recopilamos

**Nada.** Money Control no tiene servidores, ni cuentas de usuario, ni registro.
No podemos ver tus datos porque nunca se nos envían.

Todo lo que ingresas —cuentas, saldos, movimientos, categorías, presupuestos,
inversiones, bienes, préstamos, notas y tasas de cambio— se guarda en un archivo
de base de datos dentro del almacenamiento privado de la app en tu dispositivo.
Android impide que otras apps lo lean.

## Qué sale de tu dispositivo

Una sola cosa, y solo cuando la app necesita una tasa de cambio:

| Qué | A dónde va | Qué contiene |
| --- | --- | --- |
| Una consulta de tasa de cambio publicada | `api.frankfurter.dev` | Un par de códigos de moneda de tres letras y una fecha, por ejemplo `USD` a `COP` |

Esa consulta no lleva cuenta, ni identificador, ni nombre, ni monto. No puede
asociarse contigo ni con nada de lo que hayas registrado. Es un servicio público
que republica las tasas de referencia del Banco Central Europeo, y la app lo
consulta solo cuando una tasa que usas falta o está desactualizada. Si la consulta
falla, la app sigue funcionando con las tasas que ya tenía guardadas.

No se transmite nada más. No hay analítica, ni publicidad, ni rastreo, ni reportes
de fallos, ni ningún SDK de terceros que recopile datos.

## Respaldos y exportaciones

Puedes exportar tus datos como archivo de respaldo o como CSV. La app crea el
archivo y se lo entrega al menú de compartir de Android para que **tú** decidas
qué hacer con él: guardarlo, enviártelo o subirlo a una nube. La app nunca sube un
respaldo a ninguna parte ni lo envía por su cuenta.

Un archivo de respaldo contiene tus registros financieros en forma legible. Una vez
que lo compartes, queda sujeto a la política de privacidad del lugar a donde lo
enviaste.

## Bloqueo de la app

Si activas el bloqueo de la app, tu PIN nunca se guarda tal como lo escribiste. Se
guarda como un hash criptográfico con sal en el Keystore de Android, respaldado por
hardware, y solo en tu dispositivo. El desbloqueo biométrico lo maneja Android por
completo: la app solo recibe un sí o un no, y nunca ve tu huella ni tu rostro.

## Notificaciones

Los recordatorios los programa tu propio dispositivo. No hay servidor de
notificaciones ni se crea ni se envía ningún token.

## Permisos

| Permiso | Para qué |
| --- | --- |
| Internet | Para consultar tasas de cambio publicadas, como se describe arriba |
| Notificaciones | Para mostrar los recordatorios que actives |
| Biometría / huella | Para desbloquear la app, si activas el bloqueo |

Puedes rechazar o revocar las notificaciones y la biometría en los ajustes de
Android; la app sigue funcionando sin ellas.

## Menores

Money Control no está dirigida a menores de edad y no recopila información de
nadie a sabiendas.

## Eliminar tus datos

Desinstalar la app borra su base de datos y todo lo que contiene. También puedes
borrar registros individuales dentro de la app. Como no hay nada almacenado en un
servidor, no existe una copia que debamos eliminar ni una solicitud que debas
hacer; eso sí, cualquier archivo de respaldo que hayas exportado y guardado en otro
lugar queda bajo tu control.

## Cambios en esta política

Si esta política cambia, cambia también la fecha del encabezado, y la versión
vigente siempre es la publicada en la URL que aparece en la ficha de Google Play
de la app.

## Contacto

Dudas sobre esta política: `CORREO_DE_CONTACTO` *(reemplazar antes de publicar)*
