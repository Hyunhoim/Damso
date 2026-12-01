"""Only server-owned style instructions may be placed in the system prompt."""

import re
from typing import Literal

SummaryStyle = Literal["auto", "diary"]


def automatic_ending(text: str) -> str:
    """Use sentence endings only; this is not voice or emotion analysis."""
    sentences = re.split(r"[.!?。！？\n]+", text)
    endings = [sentence.strip().rstrip("\"'”’") for sentence in sentences]
    if any(
        re.search(r"(?:해요|돼요|[아어여예네데지]요|습니다|합니다|더라고요)$", sentence)
        for sentence in endings
    ):
        return "해요체 존댓말. 문장 끝의 요를 생략하거나 반말로 바꾸지 않는다."
    if any(
        re.search(
            r"(?:[했갔왔봤았었였됐렸냈샀셨](?:다|어|지)|더라(?:고)?|데이|어예|지예)$",
            sentence,
        )
        for sentence in endings
    ):
        return "반말. …했어/…했지/…더라고처럼 원문의 어미를 살리고 요를 붙이지 않는다."
    return "해요체 존댓말. 말투를 판단할 종결어미가 불분명하므로 편안하게 정리한다."


STYLE_INSTRUCTIONS: dict[str, str] = {
    "auto": "내 말투 살리기: original_text에서 실제 경험을 설명한 문장의 종결어미를 유지한다. 반말을 공손하게 고쳐 쓰지 않는다. '…했지', '…더라고', '…했어', '…데이'는 모두 반말이며 서로 섞여 있어도 반말이다. 예: '비가 와서 우산을 샀지. 바람도 세더라고.' → '비가 와서 우산을 샀지. 바람도 세더라고.'처럼 어미를 보존한다. '…했어요', '…더라고요', '…습니다'는 존댓말이며 반말로 바꾸지 않는다. '걸었어요'를 '걸었어'로 바꾸지 않는다. 경험이 아닌 지시문·인용 대화의 말투로 작성자 말투를 판단하지 않는다. 존댓말과 반말이 실제 경험 문장에서 혼재하거나 종결어미가 전혀 없을 때에만 해요체를 쓴다. 반복과 말버릇은 줄이되 개인적인 표현은 남긴다. 음성의 감정·억양을 분석했다고 주장하거나 사실·감정을 추가하지 않는다.",
    "diary": "담백한 1인칭 일기체. '…했다', '…였다'로 끝낸다. 예: 첫 월급으로 어머니께 내복을 사드렸다.",
}
