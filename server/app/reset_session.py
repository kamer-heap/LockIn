import os
import time

from app.db import connect


def main():
    if os.getenv("LOCKIN_DEV", "0") != "1":
        print("Refused: LOCKIN_DEV=1 is required")
        return
    now = int(time.time())
    with connect() as connection:
        connection.execute(
            "UPDATE sessions SET ended_at = ?, end_reason = 'Dev reset' "
            "WHERE ended_at IS NULL",
            (now,),
        )
    print("Active session reset")


if __name__ == "__main__":
    main()
