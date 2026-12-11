"""Lightweight async WebSocket ConnectionManager for `/ws/live` delta broadcasts."""

from __future__ import annotations

import asyncio
from typing import Any

from fastapi import WebSocket

from agents.app.services.state_repo import now_pkt_iso
from contracts.schemas import WebSocketDelta, WebSocketEventType


def _sanitize_payload(obj: Any) -> Any:
    """Defense-in-depth recursive filter ensuring `taskToken` never crosses the WS boundary."""
    if isinstance(obj, dict):
        return {
            key: _sanitize_payload(val)
            for key, val in obj.items()
            if key not in ("taskToken", "task_token")
        }
    if isinstance(obj, list):
        return [_sanitize_payload(item) for item in obj]
    return obj


class ConnectionManager:
    """Manages active `/ws/live` WebSocket connections and broadcasts camelCase deltas."""

    def __init__(self) -> None:
        self._connections: list[WebSocket] = []
        self._lock = asyncio.Lock()

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            if websocket not in self._connections:
                self._connections.append(websocket)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            if websocket in self._connections:
                self._connections.remove(websocket)

    async def broadcast(
        self,
        event_type: WebSocketEventType,
        payload: dict[str, Any],
    ) -> WebSocketDelta:
        """Broadcast a strictly serialized camelCase `WebSocketDelta` to all live clients."""
        safe_payload = _sanitize_payload(payload)
        delta = WebSocketDelta(
            type=event_type,
            timestamp=now_pkt_iso(),
            payload=safe_payload,
        )
        wire_frame = delta.model_dump(by_alias=True, mode="json")

        async with self._lock:
            targets = list(self._connections)

        dead_sockets: list[WebSocket] = []
        for socket in targets:
            try:
                await socket.send_json(wire_frame)
            except Exception:
                dead_sockets.append(socket)

        if dead_sockets:
            async with self._lock:
                for dead in dead_sockets:
                    if dead in self._connections:
                        self._connections.remove(dead)

        return delta
