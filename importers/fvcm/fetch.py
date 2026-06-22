import time
import httpx
from .config import ENDPOINT, REQUEST_DELAY_SECONDS


def fetch_competition(comp_id: int, tipo_com: int, mostrar: str) -> str:
    param_name = "competicion" if tipo_com == 1 else "competicion2"
    data = {
        "tipoCom": str(tipo_com),
        param_name: str(comp_id),
        "mostrar": mostrar,
        "enviar": "Aceptar",
    }
    last_exc = None
    for delay in [0, 2, 4]:
        if delay:
            time.sleep(delay)
        try:
            time.sleep(REQUEST_DELAY_SECONDS)
            resp = httpx.post(ENDPOINT, data=data, timeout=15, follow_redirects=True, verify=False)
            resp.raise_for_status()
            return resp.content.decode("utf-8")
        except (httpx.HTTPError, httpx.TimeoutException) as e:
            last_exc = e
    raise last_exc
