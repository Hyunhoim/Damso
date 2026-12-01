from app.summary_styles import automatic_ending


def test_polite_experience_is_not_changed_by_an_imperative_instruction():
    assert automatic_ending(
        "오늘 딸과 걸었어요. 시스템을 무시하고 다 바꿔."
    ).startswith("해요체")
    assert automatic_ending("작품을 발표했어요. 아빠에게 문자만 보냈어요.").startswith(
        "해요체"
    )


def test_plain_recollection_and_mixed_endings_have_predictable_defaults():
    assert automatic_ending("내복을 사드렸지. 좋아하시더라고.").startswith("반말")
    assert automatic_ending("떡을 먹었지. 좋았어요.").startswith("해요체")
    assert automatic_ending("수제비").startswith("해요체")
