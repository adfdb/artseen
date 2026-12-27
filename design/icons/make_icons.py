#!/usr/bin/env python3
"""Generate the artseen launcher icon and the four candidate designs it was chosen from
(Miró, Kandinsky, Mondrian, Klimt).

Each design is described once, in the 108 x 108 adaptive-icon grid (the launcher shows
roughly the middle 72 x 72 and guarantees only a circle of radius 33 around the centre).
The design named in CHOSEN is written as the app icon:
  - app/src/main/res/drawable/ic_launcher_{foreground,monochrome}.xml (vector drawables)
  - app/src/main/res/mipmap-anydpi/ic_launcher.xml (adaptive icon)
  - svg/<name>-mark.svg, cropped to the eye, which is pasted into the header of
    app/src/main/assets/artseen.html (update it there by hand after a change)
and every design is written as SVG next to this script, for preview.html.

Run from anywhere:  python3 design/icons/make_icons.py
"""
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.normpath(os.path.join(HERE, '..', '..', 'app', 'src', 'main', 'res'))

CREAM = '#FBF4E4'   # icon background
WHITE = '#FFFCF5'   # white of the eye
INK = '#141414'
RED = '#E5332A'
BLUE = '#1747C9'
YELLOW = '#FFD22E'
GOLD = '#E6AA1E'

C = 54.0            # centre of the grid
STROKE = 3.2        # eye outline


def f(v):
    return ('%.2f' % v).rstrip('0').rstrip('.')


def circle(cx, cy, r):
    return 'M%s,%s a%s,%s 0 1,0 %s,0 a%s,%s 0 1,0 %s,0 Z' % (
        f(cx - r), f(cy), f(r), f(r), f(2 * r), f(r), f(r), f(-2 * r))


def rect(x0, y0, x1, y1):
    return 'M%s,%s H%s V%s H%s Z' % (f(x0), f(y0), f(x1), f(y1), f(x0))


def poly(*pts):
    return 'M' + ' L'.join('%s,%s' % (f(x), f(y)) for x, y in pts) + ' Z'


def blob(*pts, tension=1.0):
    """Smooth closed curve through the points (Catmull-Rom converted to cubic Béziers)."""
    n = len(pts)
    d = 'M%s,%s' % (f(pts[0][0]), f(pts[0][1]))
    for i in range(n):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) * tension / 6, p1[1] + (p2[1] - p0[1]) * tension / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) * tension / 6, p2[1] - (p3[1] - p1[1]) * tension / 6)
        d += ' C%s,%s %s,%s %s,%s' % (f(c1[0]), f(c1[1]), f(c2[0]), f(c2[1]), f(p2[0]), f(p2[1]))
    return d + ' Z'


def spiral(cx, cy, r_out, turns, end=math.pi / 2, steps=120):
    """Clockwise Archimedean spiral from the centre outwards, ending at angle `end`
    (0 points right, pi/2 points down), as a polyline."""
    pts = []
    for i in range(steps + 1):
        t = i / steps
        a = end - (1 - t) * turns * 2 * math.pi
        r = r_out * (0.06 + 0.94 * t)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return 'M' + ' L'.join('%s,%s' % (f(x), f(y)) for x, y in pts)


# The eye: an almond from x=23 to x=85, 45 tall, centred on (54, 54).
EYE = 'M23,54 C37,25 71,25 85,54 C71,83 37,83 23,54 Z'


# A design is a list of layers. Each layer is a dict:
#   d: path data; fill / stroke: colour; w: stroke width; clip: True to clip to the eye.
def L(d, fill=None, stroke=None, w=None, clip=False):
    return dict(d=d, fill=fill, stroke=stroke, w=w, clip=clip)


def eye_base():
    return [L(EYE, fill=WHITE)]


def eye_outline():
    return [L(EYE, stroke=INK, w=STROKE)]


def miro():
    red = blob((30.4, 54.0), (27.6, 45.0), (35.4, 35.6), (49.9, 31.0), (57.4, 32.6),
               (56.4, 39.2), (48.6, 42.4), (43.4, 47.4), (38.8, 54.4))
    yellow = blob((63.5, 56.5), (71.7, 57.2), (76.5, 63.7), (75.2, 72.6), (65.2, 77.5),
                  (55.0, 76.0), (53.6, 68.8), (58.8, 63.3))
    blue = blob((55.9, 40.4), (66.4, 45.8), (69.2, 56.4), (64.2, 66.6), (52.4, 69.0),
                (45.0, 63.8), (42.8, 54.2), (47.4, 44.0))
    a, b, ctl = (36.6, 63.4), (75.1, 47.0), (60.0, 31.0)
    arc = 'M%s,%s Q%s,%s %s,%s' % (f(a[0]), f(a[1]), f(ctl[0]), f(ctl[1]), f(b[0]), f(b[1]))
    fg = eye_base() + [
        L(red, fill=RED, clip=True),
        L(yellow, fill=YELLOW, clip=True),
        L(blue, fill=BLUE, clip=True),
        L(circle(57.8, 54.6, 6.4), fill=INK),
        L(arc, stroke=INK, w=1.6),
        L(circle(a[0], a[1], 2.6), fill=INK),
        L(circle(b[0], b[1], 2.6), fill=INK),
    ] + eye_outline()
    mono = [
        L(red, fill=INK, clip=True),
        L(circle(57.8, 54.6, 6.4), fill=INK),
        L(arc, stroke=INK, w=1.8),
        L(circle(a[0], a[1], 2.8), fill=INK),
        L(circle(b[0], b[1], 2.8), fill=INK),
    ] + eye_outline()
    return fg, mono


def kandinsky():
    tri = poly((58.6, 41.2), (77.6, 30.6), (72.6, 51.0))
    line = 'M40.5,73.5 L90,51.5'
    fg = eye_base() + [
        L(circle(38.0, 46.4, 6.0), fill=YELLOW, clip=True),
        L(circle(55.0, 55.0, 14.0), fill=BLUE, clip=True),
        L(circle(54.0, 53.6, 6.8), fill=INK),
        L(line, stroke=INK, w=2.0, clip=True),
    ] + eye_outline() + [
        L(tri, fill=RED),
    ]
    ring = circle(55.0, 55.0, 14.0) + ' ' + circle(55.0, 55.0, 11.0)
    mono = [
        L(ring, fill=INK, clip=True),
        L(circle(38.0, 46.4, 4.6), fill=INK),
        L(circle(54.0, 53.6, 6.8), fill=INK),
        L(line, stroke=INK, w=2.2, clip=True),
    ] + eye_outline() + [
        L(tri, fill=INK),
    ]
    return fg, mono


def mondrian():
    x0, x1, y0, y1 = 36.4, 68.2, 43.4, 64.6
    grid = 'M%s,0 V108 M%s,0 V108 M%s,%s H108 M%s,%s H108' % (
        f(x0), f(x1), f(x0), f(y0), f(x0), f(y1))
    fg = eye_base() + [
        L(rect(x0, 0, x1, y0), fill=RED, clip=True),
        L(rect(x1, y0, 108, y1), fill=YELLOW, clip=True),
        L(rect(x0, y1, x1, 108), fill=BLUE, clip=True),
        L(grid, stroke=INK, w=2.6, clip=True),
        L(circle(52.4, 54.0, 7.8), fill=INK),
    ] + eye_outline()
    mono = [
        L(rect(x0, 0, x1, y0), fill=INK, clip=True),
        L(grid, stroke=INK, w=2.6, clip=True),
        L(circle(52.4, 54.0, 7.8), fill=INK),
    ] + eye_outline()
    return fg, mono


def klimt():
    # A gold mosaic on black, with a spiral from The Tree of Life and a black pupil that is
    # read only by its outline against a cream window and a gold tile.
    ground = poly((0, 0), (108, 0), (108, 48.8), (74.4, 48.8), (74.4, 108), (0, 108))
    window = rect(18, 51.8, 44.4, 61.4)
    square = rect(29.6, 51.8, 37.6, 61.4)
    tiles = [
        rect(18, 26, 36.4, 50.4), rect(37.8, 26, 49.2, 50.4),   # top left
        rect(18, 62.8, 36.8, 86),                                # bottom left
        rect(44.4, 65.6, 60.6, 86),                              # under the pupil
        rect(62.4, 57.4, 72.6, 86),                              # right column
    ]
    pupil = circle(52.6, 57.2, 8.4)
    sp = spiral(61.4, 43.4, 12.4, 1.75, end=0.18 * math.pi)
    fg = eye_base() + [
        L(ground, fill=INK, clip=True),
        L(window, fill=WHITE, clip=True),
        L(square, fill=INK, clip=True),
    ] + [L(t, fill=GOLD, clip=True) for t in tiles] + [
        L(circle(52.6, 57.2, 9.8), fill=INK, clip=True),
        L(sp, stroke=GOLD, w=3.4, clip=True),
        L(pupil, fill=INK),
    ] + eye_outline()
    mono = [
        L(square, fill=INK, clip=True),
        L(sp, stroke=INK, w=3.2, clip=True),
        L(pupil, fill=INK),
    ] + eye_outline()
    return fg, mono


DESIGNS = [('miro', 'Miró', miro), ('kandinsky', 'Kandinsky', kandinsky),
           ('mondrian', 'Mondrian', mondrian), ('klimt', 'Klimt', klimt)]


# ---- writers ----------------------------------------------------------------------------

def vector_xml(layers):
    out = ['<?xml version="1.0" encoding="utf-8"?>',
           '<!-- Generated by design/icons/make_icons.py; edit that script, not this file. -->',
           '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
           '    android:width="108dp"', '    android:height="108dp"',
           '    android:viewportWidth="108"', '    android:viewportHeight="108">']
    in_clip = False
    for ly in layers:
        if ly['clip'] and not in_clip:
            out += ['    <group>', '        <clip-path android:pathData="%s"/>' % EYE]
            in_clip = True
        elif not ly['clip'] and in_clip:
            out.append('    </group>')
            in_clip = False
        ind = '        ' if in_clip else '    '
        attrs = ['android:pathData="%s"' % ly['d']]
        if ly['fill']:
            attrs.append('android:fillColor="%s"' % ly['fill'])
            attrs.append('android:fillType="evenOdd"')
        if ly['stroke']:
            attrs += ['android:strokeColor="%s"' % ly['stroke'],
                      'android:strokeWidth="%s"' % f(ly['w']),
                      'android:strokeLineCap="round"', 'android:strokeLineJoin="round"']
        out.append(ind + '<path\n' + ''.join(ind + '    ' + a + '\n' for a in attrs).rstrip('\n') + '/>')
    if in_clip:
        out.append('    </group>')
    out.append('</vector>')
    return '\n'.join(out) + '\n'


def svg(layers, background=CREAM, mask=None, view='0 0 108 108', clip_id='eye'):
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">' % view,
           '<defs><clipPath id="%s"><path d="%s"/></clipPath>' % (clip_id, EYE)]
    if mask:
        out.append('<clipPath id="mask"><path d="%s"/></clipPath>' % mask)
    out.append('</defs>')
    if mask:
        out.append('<g clip-path="url(#mask)">')
    if background:
        out.append('<rect width="108" height="108" fill="%s"/>' % background)
    for ly in layers:
        a = 'd="%s"' % ly['d']
        a += ' fill="%s" fill-rule="evenodd"' % ly['fill'] if ly['fill'] else ' fill="none"'
        if ly['stroke']:
            a += ' stroke="%s" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round"' % (
                ly['stroke'], f(ly['w']))
        if ly['clip']:
            a += ' clip-path="url(#%s)"' % clip_id
        out.append('<path %s/>' % a)
    if mask:
        out.append('</g>')
    out.append('</svg>')
    return '\n'.join(out) + '\n'


ADAPTIVE = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
    <monochrome android:drawable="@drawable/ic_launcher_monochrome"/>
</adaptive-icon>
'''


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(text)


CHOSEN = 'miro'


def main():
    for name, _title, fn in DESIGNS:
        fg, mono = fn()
        write(os.path.join(HERE, 'svg', '%s.svg' % name), svg(fg))
        write(os.path.join(HERE, 'svg', '%s-mono.svg' % name), svg(mono, background=None))
        if name == CHOSEN:
            write(os.path.join(RES, 'drawable', 'ic_launcher_foreground.xml'), vector_xml(fg))
            write(os.path.join(RES, 'drawable', 'ic_launcher_monochrome.xml'), vector_xml(mono))
            write(os.path.join(RES, 'mipmap-anydpi', 'ic_launcher.xml'), ADAPTIVE)
            # Cropped to the eye and its outline, without the icon background.
            write(os.path.join(HERE, 'svg', '%s-mark.svg' % name),
                  svg(fg, background=None, view='21 29 66 50', clip_id='mark-eye'))
    print('app icon:', CHOSEN, '->', RES, '; previews ->', os.path.join(HERE, 'svg'))


if __name__ == '__main__':
    main()
