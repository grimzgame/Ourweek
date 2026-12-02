#!/usr/bin/env python3
"""위젯 레이아웃(android/app/src/main/res/layout/widget_month.xml)을 만듭니다.

비트맵 한 장 대신 실제 View 로 그리면 런처가 준 칸 크기에 그대로 맞춰지므로
(작게 그려져 왼쪽 위에 쏠리거나 글자가 줄어드는 일이) 생기지 않습니다.
"""
import os

ROWS = 6
COLS = 7
OUT = "android/app/src/main/res/layout/widget_month.xml"

INK = "#FF111827"

weekdays = ""
for i in range(1, 8):
    weekdays += f'''            <TextView
                android:id="@+id/wd{i}"
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1"
                android:gravity="center"
                android:includeFontPadding="false"
                android:maxLines="1"
                android:textColor="@color/widget_ink_3"
                android:textSize="8.3dp" />
'''

head = f'''<?xml version="1.0" encoding="utf-8"?>
<!--
  홈 화면 월 달력 위젯.

  한 장의 Bitmap 을 ImageView 에 넣던 방식은 런처(삼성 OneUI)가 위젯 칸보다
  작은 크기로 뷰를 만들어 주면 달력이 작게 줄어 왼쪽 위에 붙고 오른쪽·아래에
  빈 자리가 남았습니다. 지금은 달력 전체를 실제 View 로 조립해, 런처가 준
  크기에 정확히 맞춰 늘어나게 합니다 (모든 줄·칸이 layout_weight).
  배경은 투명입니다(홈 화면 배경이 그대로 보입니다).
-->
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <LinearLayout
        android:id="@+id/widget_panel"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical"
        android:paddingLeft="9dp"
        android:paddingTop="7dp"
        android:paddingRight="9dp"
        android:paddingBottom="6dp">

        <!-- 머리글: 2026년 12월 (왼쪽) · 💛 D+365 (오른쪽) -->
        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="17dp"
            android:orientation="horizontal">

            <TextView
                android:id="@+id/widget_title"
                android:layout_width="0dp"
                android:layout_height="match_parent"
                android:layout_weight="1"
                android:ellipsize="end"
                android:gravity="bottom|start"
                android:includeFontPadding="false"
                android:maxLines="1"
                android:singleLine="true"
                android:textColor="{INK}"
                android:textSize="11.5dp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_dday"
                android:layout_width="wrap_content"
                android:layout_height="match_parent"
                android:layout_marginLeft="6dp"
                android:ellipsize="end"
                android:gravity="bottom|end"
                android:includeFontPadding="false"
                android:maxLines="1"
                android:singleLine="true"
                android:textColor="@color/widget_ink_4"
                android:textSize="8.5dp" />
        </LinearLayout>

        <!-- 앱 상단과 같은 검은 가로선 -->
        <View
            android:layout_width="match_parent"
            android:layout_height="1dp"
            android:layout_marginTop="1dp"
            android:background="{INK}" />

        <!-- 요일 줄 -->
        <LinearLayout
            android:id="@+id/widget_week_row"
            android:layout_width="match_parent"
            android:layout_height="14dp"
            android:layout_marginTop="3.5dp"
            android:orientation="horizontal">

{weekdays}
        </LinearLayout>

        <!-- 달력 칸 (줄 6개 · 칸 7개, 모두 weight 로 늘어남) -->
        <LinearLayout
            android:id="@+id/widget_grid"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_marginTop="2.5dp"
            android:layout_weight="1"
            android:orientation="vertical" />
    </LinearLayout>
</FrameLayout>
'''


def cell(index):
    """달력 한 칸: 날짜 숫자 + 일정 두 줄 (색 막대 + 제목)"""
    return f'''                    <LinearLayout
                        android:layout_width="0dp"
                        android:layout_height="match_parent"
                        android:layout_weight="1"
                        android:gravity="top|center_horizontal"
                        android:orientation="vertical">

                        <TextView
                            android:id="@+id/c{index}_num"
                            android:layout_width="15dp"
                            android:layout_height="15dp"
                            android:gravity="center"
                            android:includeFontPadding="false"
                            android:maxLines="1"
                            android:textColor="{INK}"
                            android:textSize="10dp" />

                        <LinearLayout
                            android:id="@+id/c{index}_e1"
                            android:layout_width="wrap_content"
                            android:layout_height="10.2dp"
                            android:layout_marginTop="0.5dp"
                            android:gravity="center_vertical"
                            android:orientation="horizontal"
                            android:visibility="gone">

                            <View
                                android:id="@+id/c{index}_e1b"
                                android:layout_width="2dp"
                                android:layout_height="5.4dp"
                                android:layout_marginRight="2.8dp"
                                android:background="@color/widget_kevin" />

                            <TextView
                                android:id="@+id/c{index}_e1t"
                                android:layout_width="wrap_content"
                                android:layout_height="wrap_content"
                                android:ellipsize="end"
                                android:includeFontPadding="false"
                                android:maxLines="1"
                                android:singleLine="true"
                                android:textColor="{INK}"
                                android:textSize="7.4dp" />
                        </LinearLayout>

                        <LinearLayout
                            android:id="@+id/c{index}_e2"
                            android:layout_width="wrap_content"
                            android:layout_height="10.2dp"
                            android:gravity="center_vertical"
                            android:orientation="horizontal"
                            android:visibility="gone">

                            <View
                                android:id="@+id/c{index}_e2b"
                                android:layout_width="2dp"
                                android:layout_height="5.4dp"
                                android:layout_marginRight="2.8dp"
                                android:background="@color/widget_kevin" />

                            <TextView
                                android:id="@+id/c{index}_e2t"
                                android:layout_width="wrap_content"
                                android:layout_height="wrap_content"
                                android:ellipsize="end"
                                android:includeFontPadding="false"
                                android:maxLines="1"
                                android:singleLine="true"
                                android:textColor="{INK}"
                                android:textSize="7.4dp" />
                        </LinearLayout>
                    </LinearLayout>
'''


def vline():
    return '''                    <View
                        android:layout_width="0.8dp"
                        android:layout_height="match_parent"
                        android:background="@color/widget_line" />
'''


def row(r):
    cells = []
    for c in range(COLS):
        if c:
            cells.append(vline())
        cells.append(cell(r * COLS + c + 1))
    return f'''                <LinearLayout
                    android:id="@+id/widget_row{r + 1}"
                    android:layout_width="match_parent"
                    android:layout_height="0dp"
                    android:layout_weight="1"
                    android:orientation="horizontal">

{''.join(cells)}                </LinearLayout>
'''


def hline(r):
    return f'''                <View
                    android:id="@+id/widget_h{r}"
                    android:layout_width="match_parent"
                    android:layout_height="0.8dp"
                    android:background="@color/widget_line" />
'''


body = []
for r in range(ROWS):
    if r:
        body.append(hline(r))
    body.append(row(r))

# grid 안쪽에 줄들을 넣습니다 — 위에서 만든 조각을 widget_grid 안으로.
grid_open = '''        <LinearLayout
            android:id="@+id/widget_grid"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_marginTop="2.5dp"
            android:layout_weight="1"
            android:orientation="vertical">
'''
grid_close = '''        </LinearLayout>
'''

text = head
# head 끝의 빈 grid 를 실제 grid 로 바꿉니다
marker = '''        <LinearLayout
            android:id="@+id/widget_grid"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_marginTop="2.5dp"
            android:layout_weight="1"
            android:orientation="vertical" />
'''
idx = text.index(marker)
hint_xml = """        <TextView
            android:id=\"@+id/widget_hint\"
            android:layout_width=\"match_parent\"
            android:layout_height=\"13dp\"
            android:gravity=\"center\"
            android:includeFontPadding=\"false\"
            android:maxLines=\"1\"
            android:textColor=\"@color/widget_ink_4\"
            android:textSize=\"8.2dp\"
            android:visibility=\"gone\" />

"""
text = text[:idx] + grid_open + ''.join(body) + grid_close + hint_xml + text[idx + len(marker):]

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    f.write(text)
print("wrote", OUT, len(text.splitlines()), "lines")
