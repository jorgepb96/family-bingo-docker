# Bingo en directo

Bingo con bombo 3D para ver y oír todos a la vez, desde la tele, el ordenador o el móvil. El servidor dirige la partida: todos ven la misma bola en el mismo momento.

## Ponerlo en marcha

En tu servidor:

```bash
git clone https://github.com/jorgepb96/family-bingo-docker.git && cd family-bingo-docker
```

```bash
cp .env.example .env
```

```bash
docker compose up -d --build
```

Ábrelo en `http://IP-DE-TU-SERVIDOR:8090`. Hace falta Internet solo para construir la imagen; después funciona sin conexión.

## Ajustes (`.env`)

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `BINGO_PORT` | 8090 | Puerto de la web |
| `BINGO_PIN` | vacío | PIN para dirigir. Vacío: cualquiera que entre puede sacar bolas |
| `BINGO_MIN` / `BINGO_MAX` | 0 / 90 | Bolas de la primera partida |
| `BINGO_INTERVAL` | 12 | Segundos entre bolas en automático (de 7 a 60) |

El rango (última bola de 15 a 200, empezando en 0 o en 1) y el ritmo se cambian también desde la web. Tras editar `.env`, repite `docker compose up -d`. Los valores de rango y ritmo de `.env` solo cuentan en la primera partida: luego manda la última que se guardó.

## Cómo se juega

- **Cartón físico:** entra con «Papel». Pulsa «¡Línea!» o «¡Bingo!» para cantar: la partida se detiene hasta que quien dirige la dé por buena.
- **Cartón en pantalla:** elige de 1 a 4. Se marcan solos y el premio se canta solo.
- Si alguien canta en papel con la misma bola que ha premiado a otro, comparten premio. El plazo acaba al salir la siguiente bola.
- **Automático** saca bolas al ritmo elegido, aunque quien dirige cierre su navegador. Se detiene con un bingo, al acabarse las bolas o a los 30 segundos de quedarse la sala vacía.
- La barra espaciadora saca bola. Pulsar la última bola repite el número en voz alta.

## Si lo publicas en Internet

Pon un `BINGO_PIN` y usa un proxy con HTTPS que permita WebSocket. Con HTTPS, además, el móvil mantiene la pantalla encendida durante la partida.

## App para Android TV y Google TV

[INSTALAR_APP.md](INSTALAR_APP.md) dice en qué aparatos funciona y trae un prompt listo para que la instale un agente.

`./tv/compilar.sh` (con Docker y Node) crea `tv/out/bingo-tv.apk`: el bingo entero dentro de la tele. No hace falta servidor ni internet; los móviles entran por el wifi de casa sin instalar nada.

1. Abre el bingo en la tele y escanea el QR con el móvil. Tiene que estar en el mismo wifi, no en la red de invitados, y sin VPN.
2. Pon tu nombre y elige de 1 a 4 cartones, o «Papel» si juegas con cartón físico.
3. La primera persona que entra dirige: ajusta, empieza, pausa y repite partida desde su móvil. También se puede todo con el mando.

- **Quién sella los cartones** se elige en «Ajustes». *Se sellan solos*: los números se marcan al caer la bola y el premio se canta solo. *Cada uno los suyos*: hay que tocar cada número y cantar línea o bingo; la tele comprueba que es verdad y, si no lo es, la partida sigue.
- **Apostar** es opcional y viene apagado. En «Ajustes» se elige cuánto pone cada cartón; desde el móvil de quien dirige vale cualquier cantidad hasta 100 €. Todos ponen lo mismo, y quien juega con papel cuenta como un cartón. El bote se acumula partida tras partida hasta «Terminar la tanda»: el 80 % se reparte según los bingos ganados y el 20 % según las líneas. Una partida cortada no cobra a nadie. La app solo lleva las cuentas, no mueve dinero.
- También se ajustan la primera y la última bola y los segundos entre bolas.
- La tele enseña cuánto le falta a cada uno. Con cartón de papel se canta desde el móvil y decide quien dirige, o el mando.
- Si un móvil se bloquea o pierde la conexión, al volver conserva sus cartones. Quien llega con más de cinco bolas fuera espera a la siguiente partida.
- OK pausa y sigue. Atrás abre el menú (QR para entrar, sonido, terminar) y, en la sala de espera, sale. La partida se guarda.
- Se instala con `adb install -r tv/out/bingo-tv.apk`. Guarda `tv/out/firma.jks`: sin esa clave habría que desinstalar la app para actualizarla.

La app se ajusta a cada tele: al arrancar mide su gráfica y elige la resolución del 3D. `adb logcat -s BINGO` muestra lo elegido.

Para probarla sin tele:

| Orden | Qué hace |
|---|---|
| `node tv/prueba/banco.mjs` | La tele en `http://localhost:8485` y los móviles en el puerto 8484 |
| `node tv/prueba/probar.mjs` | Juega por la red con cuatro móviles en Chrome. Con `ENTERA=1`, hasta el bingo; con `DINERO=1`, una tanda con apuesta |
| `node tv/prueba/medir.mjs` | Mide los tirones del arranque con la CPU frenada. Con `GPU=floja`, también sin gráfica |

Las tres necesitan antes `./tv/compilar.sh`.

## Voz

Lee con la voz española del dispositivo. Si no tiene ninguna, usa una más robótica incluida en el servidor. Se elige en «Sonido y voz».
