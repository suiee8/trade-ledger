"""Exact hashes of bundled synthetic journals, including historical versions and CRLF copies."""

from typing import Final

DEMO_HASHES: Final = frozenset(
    {
        # Downloadable template with its example trades intact.
        "3ab19e4c9dde29d5e791ec0488def028e5e2321a9a18484a7ca50f3c55f04be7",
        "8709cb9c88ea3275913666af09914ccc620918d69ff37d083e1ae55cd35eac60",
        "b088598cc3e599442bbe281f8b1cac22a3b5e2bce1066038584c0e8310e08ff7",
        "f67dd741575978fde8f352b4a2a20d5bbf5203e41cd6b68d4642abeae6587596",
        # synthetic_preview
        "5104b4282a9464ca4852879e403a0078c4b189a8fee35cfe14921a98dfa8f9ed",
        "5462248d4e4c9891ce48560783d8b4109aef576107f75f17fb133eea0477525b",
        # synthetic_100k
        "1d6e64f613140b4b36832ac393400915578893cef66f643c282571ab284f1296",
        "8b9aa5de9de0aed1d824e2b5e76077f07dab97abfdbb01babaf37ab3086459e0",
        # coach_planted
        "5f481ef6250d2bdffa1a89522f5c78788bf5c2a69f830e2da1c0f4b549466ce9",
        "aa5102dc3f7ca6ec7016d4ff370d29de76637f08c0fd1140798dc925cf0bbd20",
        # coach_noise
        "06fa35786f21bb2825513386b4803639ae40c4677d5bcbbbe5452f96bb95d719",
        "5d6193e4c4e680452cb43897cb8888eeaf8a458ff9cc262e99fe53abfdc927f8",
    }
)
