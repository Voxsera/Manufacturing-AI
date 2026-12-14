"""Early warning: the expected result from the project brief."""
from signal_api.early_warning import early_warning


def test_c01_r01_is_flagged_127_minutes_before_its_stop(con):
    ew = early_warning(con)
    assert ew["total_readings"] == 14784
    assert ew["flagged_readings"] == 3
    assert [a["asset"] for a in ew["assets"]] == ["C01-R01"]
    a = ew["assets"][0]
    assert a["first_flag_at"] == "2026-09-01 08:01"
    assert a["next_stop"]["start_at"] == "2026-09-01 10:08"
    assert a["next_stop"]["lead_time_min"] == 127
    assert a["next_stop"]["reason"] == "COOLING_FAULT"


def test_matches_reference(con, reference_snapshot):
    from tests.test_kpis import _diff

    assert _diff(early_warning(con), reference_snapshot["early_warning"]) == []


def test_a_stricter_threshold_flags_fewer_readings(con):
    assert early_warning(con, z=4)["flagged_readings"] <= early_warning(con)["flagged_readings"]
