#!/usr/bin/env python3
"""フォントをページで使う文字だけに絞って assets/fonts/ に置き、assets/css/fonts.css を作る。

使い方（index.html や JS の文言を変えたら、もう一度実行する）:
    python3 tools/build-fonts.py

- Noto Sans JP：index.html・JS・CSS に出てくる文字（コメントは除く）＋英数字・記号・かなだけに絞る
  （ない文字は別の日本語フォントで表示されるので、文言を変えたら必ず再実行する）
  （Google Fonts の配布のままだと 1 太さ 40 ファイル以上・計約 1.2MB 読み込まれる）
- Manrope：英字用の可変フォントをそのまま置く（範囲を絞ってもサイズは変わらない）
"""
import pathlib
import re
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_DIR = ROOT / 'assets' / 'fonts'
CSS_OUT = ROOT / 'assets' / 'css' / 'fonts.css'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req) as r:
        return r.read()


def page_chars():
    files = [*sorted(ROOT.glob('*.html')), *sorted((ROOT / 'assets' / 'js').glob('*.js')), ROOT / 'assets' / 'css' / 'style.css']
    chars = set()
    for f in files:
        src = f.read_text(encoding='utf-8')
        # 画面に出ないコメントの文字は数えない
        src = re.sub(r'<!--.*?-->|/\*.*?\*/', '', src, flags=re.S)
        src = re.sub(r'(^|[^:\'"])//[^\n]*', r'\1', src)
        chars |= set(src)
    # あとで文言を少し変えても困らないよう、英数字・記号・ひらがな・カタカナは全部入れておく
    ranges = [(0x20, 0x7E), (0x3041, 0x3093), (0x30A1, 0x30F6), (0x30FC, 0x30FC)]
    for a, b in ranges:
        chars |= {chr(c) for c in range(a, b + 1)}
    return ''.join(sorted(c for c in chars if ord(c) >= 0x20))


def build(family_query, name, text=None):
    url = f'https://fonts.googleapis.com/css2?family={family_query}&display=swap'
    if text:
        url += '&text=' + urllib.parse.quote(text)
    css = fetch(url).decode()
    if text and css.count('@font-face') != family_query.count(';') + 1:
        raise SystemExit('Google Fonts が文字の絞り込みを無視しました（文字が多すぎる）。フォントは書き換えていません。')
    out = []
    for i, block in enumerate(re.findall(r'(?:/\* [^*]+ \*/\s*)?@font-face \{.*?\}', css, re.S)):
        src = re.search(r'url\((https://[^)]+)\)', block).group(1)
        weight = re.search(r'font-weight: ([^;]+);', block).group(1).replace(' ', '-')
        subset = re.match(r'/\* ([^*]+) \*/', block)
        tag = subset.group(1).strip() if subset else 'subset'
        fname = f'{name}-{weight}-{tag}.woff2' if subset else f'{name}-{weight}.woff2'
        (FONT_DIR / fname).write_bytes(fetch(src))
        out.append(block.replace(src, f'../fonts/{fname}'))
        print(f'  {fname}  {(FONT_DIR / fname).stat().st_size // 1024}KB')
    return out


def main():
    text = page_chars()
    print(f'文字数: {len(text)}')
    # 先に絞り込めるか確かめてから、古いファイルを消す
    # 絞り込みが効くと 1 太さ 1 ファイルで返る。文字が多すぎると無視され、細かく分かれたファイルで返る
    if fetch('https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400&text=' + urllib.parse.quote(text)).decode().count('@font-face') != 1:
        raise SystemExit('Google Fonts が文字の絞り込みを無視しました（文字が多すぎる）。フォントは書き換えていません。')
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    for old in FONT_DIR.glob('*.woff2'):
        old.unlink()
    blocks = build('Manrope:wght@400..800', 'manrope')
    blocks += build('Noto+Sans+JP:wght@400;600', 'notosansjp', text)
    CSS_OUT.write_text('/* tools/build-fonts.py で作成。手で書き換えない */\n' + '\n'.join(blocks) + '\n', encoding='utf-8')
    print(f'書き出し: {CSS_OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
