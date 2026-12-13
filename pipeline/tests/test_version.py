import json

import pytest

from ed import version

FILES = ("rates", "target", "sloos", "chgdel", "ppi", "loans", "expenses")


def _payloads(months=("2026-09", "2026-10", "2026-11")):
    p = {name: {} for name in FILES}
    p["loans"] = {"months": list(months), "types": {"all": {}}}
    p["expenses"] = {"years": [2023, 2025], "columns": {"type": []}, "rows": 0}
    p["manifest"] = {"generated": "2026-12-13", "data_through": {}, "sources": {}}
    return p


def test_write_refuses_existing_version(tmp_path):
    version.write("2026-12", _payloads(), tmp_path)
    with pytest.raises(FileExistsError):
        version.write("2026-12", _payloads(), tmp_path)


def test_write_creates_eight_files(tmp_path):
    folder = version.write("2026-12", _payloads(), tmp_path)
    assert sorted(f.stem for f in folder.iterdir()) == sorted((*FILES, "manifest"))


def test_manifest_lists_all_versions_newest_first(tmp_path):
    version.write("2026-10", _payloads(), tmp_path)
    version.write("2026-12", _payloads(), tmp_path)
    folder = version.write("2026-11", _payloads(), tmp_path)
    manifest = json.loads((folder / "manifest.json").read_text())
    assert manifest["version"] == "2026-11"
    assert manifest["versions"] == ["2026-12", "2026-11", "2026-10"]


def test_preliminary_months_are_last_two(tmp_path):
    folder = version.write("2026-12", _payloads(), tmp_path)
    manifest = json.loads((folder / "manifest.json").read_text())
    assert manifest["preliminary_months"] == ["2026-10", "2026-11"]


def test_no_identifier_strings_in_output(tmp_path):
    folder = version.write("2026-12", _payloads(), tmp_path)
    banned = ("cik", "accession", "zip", "name", "address", "asset_number")
    for path in folder.iterdir():
        text = path.read_text()
        for key in banned:
            assert f'"{key}"' not in text, (path.name, key)


def test_write_rejects_identifier_keys(tmp_path):
    bad = _payloads()
    bad["loans"]["types"]["all"]["2026-11"] = {"window": {"asset_number": "1"}}
    with pytest.raises(ValueError, match="asset_number"):
        version.write("2026-12", bad, tmp_path)
    assert not (tmp_path / "data" / "v" / "2026-12").exists()


def test_write_rejects_bad_version_string(tmp_path):
    with pytest.raises(ValueError):
        version.write("2026-13", _payloads(), tmp_path)


def test_diff_reports_new_loans_and_latest_dates(tmp_path):
    old_p = _payloads()
    old_p["rates"] = {"effr": {"dates": ["2026-11-27"], "values": [3.9]}}
    old_p["loans"]["types"]["all"] = {"2026-11": {"month": {"n": 40}}}
    old = version.write("2026-11", old_p, tmp_path)
    new_p = _payloads()
    new_p["rates"] = {"effr": {"dates": ["2026-12-11"], "values": [3.9]}}
    new_p["loans"]["types"]["all"] = {"2026-11": {"month": {"n": 52}}}
    new_p["expenses"]["rows"] = 7
    new = version.write("2026-12", new_p, tmp_path)
    text = version.diff(old, new)
    assert "Loans: 52 (12 new)" in text
    assert "Expense rows: 7 (7 new)" in text
    assert "effr: through 2026-12-11 (was 2026-11-27)" in text


def test_diff_with_no_prior_version(tmp_path):
    new = version.write("2026-12", _payloads(), tmp_path)
    assert "First version" in version.diff(None, new)


def test_write_rejects_identifier_keys_in_any_case(tmp_path):
    bad = _payloads()
    bad["expenses"]["columns"]["ZIP"] = []
    with pytest.raises(ValueError, match="ZIP"):
        version.write("2026-12", bad, tmp_path)


def test_last_date_skips_trailing_no_value_days():
    assert version.last_date({"dates": ["a", "b", "c"], "values": [1.0, None, None]}) == "a"
    assert version.last_date({"dates": [], "values": []}) is None


def test_write_updates_latest_pointer(tmp_path):
    version.write("2026-11", _payloads(), tmp_path)
    version.write("2026-12", _payloads(), tmp_path)
    version.write("2026-10", _payloads(), tmp_path)
    pointer = json.loads((tmp_path / "data" / "latest.json").read_text())
    assert pointer == {"version": "2026-12", "versions": ["2026-12", "2026-11", "2026-10"]}
