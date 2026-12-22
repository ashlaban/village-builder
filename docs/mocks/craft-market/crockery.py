"""When does a household switch from wooden to clay crockery? (thread "Investigate how craftsmen judge the market", 21 Dec 2026)

A reckoning, not a simulation: what a year's crockery costs a household by source, and how large clay's bonuses (variety, standing,
health; Kim, 21 Dec) must be, in rations a year, for it to choose clay. The game has no numbers for crockery yet, so those marked
ASSUMED are guesses, and the wood's life is varied. Run: python3 crockery.py (beside potters.py)
"""
from potters import odds, life, rate, WHEEL, SHOP_H, SPEED, LAND

PIECES = 9              # ASSUMED: pieces a household wears out a year, in clay of sound grade (12 with cooking pot and crocks)
WOOD_ROW = (0.7, 1, 1.1, 1.25, 1.5)   # sim/workmanship's common row: a wooden piece's life by grade
TURN_H, CARVE_H = 0.5, 1.0            # ASSUMED: hours a piece on the lathe, and carved at home
OWN = 0.05              # a farmer's skill at carving
MARKUP = 1.5            # ASSUMED: clay's price over the potter's own hours (a buyer without clay has no hours of its own to compare)


def wood_life(s):
    return sum(p * l for p, l in zip(odds(s), WOOD_ROW))


def carved(ratio):      # carved at the own hearth
    return PIECES / (ratio * wood_life(OWN)) * CARVE_H / rate(OWN) * LAND


def turned(s, ratio):   # bought of a woodworker of skill s, halfway between the two sides' hours
    return PIECES / (ratio * wood_life(s)) * (TURN_H / rate(s) + CARVE_H / rate(OWN)) / 2 * LAND


def clay(s):            # bought of a potter of skill s with a wheel
    return PIECES / life(s + WHEEL) * SHOP_H / rate(s) * MARKUP * LAND


def walk(d):            # one trip a year, there and back
    return 2 * d / SPEED * LAND


if __name__ == '__main__':
    print("Clay crockery, rations a year at the potter's door: " + ', '.join(f"skill {s:g}: {clay(s):.1f}" for s in (0, 0.25, 0.5, 0.75, 1)))
    print("Walk, rations a year: " + ', '.join(f"{d} steps: {walk(d):.1f}" for d in (0, 9, 18, 27)) + "\n")
    print("Bonus clay needs, rations a year (0 = clay wins on cost alone); the turner lives in the village, the potter 18 steps off\n")
    print("| a wooden piece lasts, against clay | wood is | wood costs | new potter (0) | able (0.25) | skilled (0.5) | master (1) |")
    print("| --- | --- | --- | --- | --- | --- | --- |")
    for ratio in (0.5, 0.7, 0.9):
        for name, cost in (('carved at home', carved(ratio)), ('of a skilled turner', turned(0.5, ratio)), ('of a master turner', turned(1, ratio))):
            need = [max(0.0, clay(s) + walk(18) - cost) for s in (0, 0.25, 0.5, 1)]
            print(f"| {ratio:g} | {name} | {cost:.1f} | " + ' | '.join(f"{n:.1f}" for n in need) + " |")
