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

`./tv/compilar.sh` (con Docker y Node) crea `tv/out/bingo-tv.apk`: el bingo dentro de la tele, siempre en automático y sin móviles, servidor ni internet. Se juega con cartones de papel.

- OK pausa y sigue; con las flechas se cambia el ritmo, se abre una partida nueva o el sonido y la voz.
- Atrás pausa la partida y, si ya está parada, sale. La partida se guarda.
- Se instala con `adb install -r tv/out/bingo-tv.apk`. Guarda `tv/out/firma.jks`: sin esa clave habría que desinstalar la app para actualizarla.

## Voz

Lee con la voz española del dispositivo. Si no tiene ninguna, usa una más robótica incluida en el servidor. Se elige en «Sonido y voz».
