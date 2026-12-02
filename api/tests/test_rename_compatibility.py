import logging

import keyring
import pytest

from trade_ledger.llm.secrets import LEGACY_SERVICE, SERVICE, KeyringSecrets
from trade_ledger.settings import CURRENT_ENV_PREFIX, LEGACY_ENV_PREFIX, Settings


def test_legacy_environment_fallback(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    legacy = LEGACY_ENV_PREFIX + "PORT"
    current = CURRENT_ENV_PREFIX + "PORT"
    monkeypatch.delenv(current, raising=False)
    monkeypatch.setenv(legacy, "8101")
    with caplog.at_level(logging.WARNING):
        assert Settings(_env_file=None).port == 8101  # type: ignore[call-arg]
    assert legacy in caplog.text
    assert "8101" not in caplog.text
    caplog.clear()

    monkeypatch.setenv(current, "8102")
    assert Settings(_env_file=None).port == 8102  # type: ignore[call-arg]
    assert legacy not in caplog.text


def test_keychain_migrates_on_read(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = "test-provider"
    entries = {(LEGACY_SERVICE, provider): "sample-value"}

    def get(service: str, username: str) -> str | None:
        return entries.get((service, username))

    def save(service: str, username: str, value: str) -> None:
        entries[(service, username)] = value

    def remove(service: str, username: str) -> None:
        del entries[(service, username)]

    monkeypatch.setattr(keyring, "get_password", get)
    monkeypatch.setattr(keyring, "set_password", save)
    monkeypatch.setattr(keyring, "delete_password", remove)

    assert KeyringSecrets().get(provider) == "sample-value"
    assert entries == {(SERVICE, provider): "sample-value"}
