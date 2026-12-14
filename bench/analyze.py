#!/usr/bin/env python3
"""Turn bench/results/results.json + wasm.json into the tables in README/summary."""
import json, os, statistics, sys

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, 'results')

def load(name):
    with open(os.path.join(RES, name), encoding='utf-8') as f:
        return json.load(f)

def fmt(ns):
    if ns is None: return 'n/a'
    if ns >= 1_000_000: return f'{ns/1e6:.2f} ms'
    if ns >= 1000: return f'{ns/1000:.1f} µs'
    return f'{ns:.0f} ns'

def main():
    j = load('results.json')
    w = load('wasm.json') if os.path.exists(os.path.join(RES, 'wasm.json')) else None
    spawn = {x['case']: x for x in j['spawn']}
    side = {x['case']: x for x in j['sidecar']['cases']}
    wasm = {x['case']: x for x in w['cases']} if w else {}
    sizes = j['sizes']
    lines = []
    lines.append('# 自动生成的数值摘要（analyze.py）')
    lines.append('')
    lines.append(f"生成时间 {j['generatedAt']} · Node {j['node']} · {j['platform']} · {j['cpu']} · {j['rustVersion']}")
    lines.append('')
    lines.append('## 正确性')
    lines.append('')
    lines.append(f"- 主用例：{sum(1 for c in j['cases'] if c['allIdentical'])}/{len(j['cases'])} 个（JS naive/word32/word64 与 Rust naive/chunked 的 prefix/suffix/aChanged/bChanged 完全一致）。")
    c = j['correctness']
    lines.append(f"- 边界用例：{c.get('edgeCases', 14)} 个；随机模糊：{c['fuzz']['cases']} 对，mismatch={c['fuzz']['mismatches']}。")
    if w: lines.append(f"- wasm32 实现：{sum(1 for x in w['cases'] if x['identical'])}/{len(w['cases'])} 个用例一致；allIdentical={w['allIdentical']}。")
    lines.append('')
    lines.append('## 逐用例中位数（ns）')
    lines.append('')
    lines.append('| case | JS naive | JS word32 | JS word64 | Rust naive | Rust chunked | spawn | sidecar 往返 | wasm copy+diff | wasm 仅调用 |')
    lines.append('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
    for x in j['cases']:
        k = x['case']; ww = wasm.get(k, {})
        lines.append('| {k} | {jn} | {jw32} | {jw64} | {rn} | {rc} | {sp} | {rt} | {wcd} | {wco} |'.format(
            k=k, jn=x['js']['naive']['medianNs'], jw32=x['js']['word32']['medianNs'], jw64=x['js']['word64']['medianNs'],
            rn=x['rust']['naive']['medianNs'], rc=x['rust']['chunked']['medianNs'],
            sp=spawn[k]['medianNs'], rt=side[k]['roundTrip']['medianNs'],
            wcd=ww.get('copyAndDiff', {}).get('medianNs', 'n/a'), wco=ww.get('callOnly', {}).get('medianNs', 'n/a')))
    lines.append('')
    lines.append('## 按大小的六种编辑中位数（ns）')
    lines.append('')
    lines.append('| size | JS naive | JS word32 | JS word64 | Rust naive | Rust chunked | spawn | sidecar 往返 | wasm copy+diff |')
    lines.append('|---|---:|---:|---:|---:|---:|---:|---:|---:|')
    for size in sizes:
        cs = [x for x in j['cases'] if x['size'] == size]
        def med(keypath, src=None):
            vals = []
            for x in cs:
                o = x
                for p in keypath.split('.'): o = o[p]
                vals.append(o['medianNs'])
            return round(statistics.median(vals))
        sp = round(statistics.median([spawn[x['case']]['medianNs'] for x in cs]))
        rt = round(statistics.median([side[x['case']]['roundTrip']['medianNs'] for x in cs]))
        wcd = round(statistics.median([wasm[x['case']]['copyAndDiff']['medianNs'] for x in cs])) if w else 'n/a'
        lines.append(f"| {size} | {med('js.naive')} | {med('js.word32')} | {med('js.word64')} | {med('rust.naive')} | {med('rust.chunked')} | {sp} | {rt} | {wcd} |")
    lines.append('')
    lines.append('## 派生对比（按大小中位数）')
    lines.append('')
    lines.append('| size | JS naive→Rust chunked | JS word64→Rust chunked | JS naive→JS word64 | Rust chunked 省下的时间 | spawn / Rust chunked | sidecar往返 / Rust chunked | sidecar往返 / JS naive |')
    lines.append('|---|---:|---:|---:|---:|---:|---:|---:|')
    for size in sizes:
        cs = [x for x in j['cases'] if x['size'] == size]
        def m(arr): return statistics.median(arr)
        jn = m([x['js']['naive']['medianNs'] for x in cs]); jw = m([x['js']['word64']['medianNs'] for x in cs])
        rn = m([x['rust']['naive']['medianNs'] for x in cs]); rc = m([x['rust']['chunked']['medianNs'] for x in cs])
        sp = m([spawn[x['case']]['medianNs'] for x in cs]); rt = m([side[x['case']]['roundTrip']['medianNs'] for x in cs])
        lines.append(f'| {size} | {jn/rc:.1f}× | {jw/rc:.1f}× | {jn/jw:.1f}× | {fmt(jn-rc)} | {sp/rc:.1f}× | {rt/rc:.1f}× | {rt/jn:.2f}× |')
    lines.append('')
    lines.append('## 周边链路成本（同一台机、单次循环均值，ns）')
    lines.append('')
    lines.append('| size | markup 字节 | JSON 字节 | JSON.stringify | base64 编码 | base64 解码+JSON.parse | 三者合计 | JS naive 占三者合计 |')
    lines.append('|---|---:|---:|---:|---:|---:|---:|---:|')
    for p in j['pipeline']:
        tot = p['jsonStringifyNs'] + p['base64EncodeNs'] + p['base64DecodeJsonParseNs']
        jn = [x for x in j['cases'] if x['size'] == p['size']]
        jnaive = statistics.median([x['js']['naive']['medianNs'] for x in jn])
        lines.append(f"| {p['size']} | {p['markupBytes']} | {p['jsonBytes']} | {p['jsonStringifyNs']} | {p['base64EncodeNs']} | {p['base64DecodeJsonParseNs']} | {tot} | {jnaive/tot*100:.1f}% |")
    lines.append('')
    out = os.path.join(RES, 'summary.md')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    print('wrote', out)
    print('\n'.join(lines[:12]))

if __name__ == '__main__':
    main()
