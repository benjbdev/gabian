"""Who walks round the Vieux-Port: bodies, garments, colours. Read by people.py."""
SKIN, TOP, BOTTOM, HAIR, SHOE, KEEP, EYE, LENS, MOUTH, PRINT, LEATHER = range(11)
S, C = 'makehuman_system_assets_cc0', 'clothes'
SKINS = [(n, f'{S}/skins/{n}') for n in ('young_caucasian_female', 'young_caucasian_female2', 'middleage_caucasian_female', 'old_caucasian_female', 'young_african_female', 'middleage_african_female', 'young_asian_female',
  'young_caucasian_male', 'young_caucasian_male2', 'middleage_caucasian_male', 'old_caucasian_male', 'young_african_male', 'middleage_african_male', 'middleage_asian_male')]
KI = {n: i for i, (n, _) in enumerate(SKINS)}
cl = lambda pack, n: f'{pack}/clothes/{n}'; hr = lambda n: f'{S}/hair/{n}'; sh = lambda n: f'shoes02_ccby/clothes/{n}'
def hipsplit(lo, hi, J): return TOP if (lo + hi)/2 > J[0][1] + .1 else BOTTOM            # shirt above, trousers below
def suit(n, top='tee', bottom='raw', **k): return (cl(S, n), TOP, dict(split=hipsplit, tint={TOP: top, BOTTOM: bottom}, **k))
FL, ML = [(.7, .14, .88, .32)], [(.48, .08, .64, .24)]
def face(eye='brown', brow='eyebrow001', lash='eyelashes01'):
    return [(f'{S}/eyes/low-poly', EYE, dict(dens=2.6, pic=f'{S}/eyes/materials/{eye}_eye.png')), (f'{S}/eyebrows/{brow}', HAIR, dict(tint='grey', dens=1.6, nokill=1)), (f'{S}/teeth/teeth_base', MOUTH, dict(dens=.5, keep=260, nokill=1))] + ([(f'{S}/eyelashes/{lash}', HAIR, dict(tint='grey', dens=1.2, nokill=1))] if lash else [])
MAG = {'caucasian': .72, 'african': .28}; SMILE = {'expression/units/caucasian/mouth-corner-puller': .28, 'expression/units/caucasian/eyebrows-left-up': .35, 'expression/units/caucasian/eyebrows-right-up': .35, 'expression/units/caucasian/eyebrows-left-inner-up': .5, 'expression/units/caucasian/eyebrows-right-inner-up': .5}
FEM = {'eyes/eye-scale-incr': .35, 'chin/chin-width-decr': .45, 'nose/nose-scale-horiz-decr': .3, 'mouth/mouth-upperlip-volume-incr': .35, 'mouth/mouth-lowerlip-volume-incr': .3, 'chin/chin-prominent-decr': .25, 'head/head-oval': .45, 'eyes/eye-height2-incr': .3}
CAST = [
 dict(name='w1', sex='f', age={'young': 1}, race={'caucasian': 1}, weight=.42, muscle=.5, tall=.52, face={**FEM, 'nose/nose-scale-vert-decr': .3, **SMILE},
  wear=[(cl('dress01_cc0', 'toigo_camisole_dress_with_full_skirt'), PRINT, dict(keep=2600)), (sh('elvs_flatshoe_bow1'), SHOE, dict(tint='grey', nokill=1)), (hr('long01'), HAIR, dict(tint='grey', dens=.9, keep=2000))] + face(eye='lightblue'),
  meta=dict(skins=[0, 1, 0], hair='f', dress=1)),
 dict(name='w2', sex='f', age={'young': .85, 'old': .15}, race={'african': 1}, weight=.55, muscle=.45, tall=.5, face={**FEM, 'cheek/cheek-bones-incr': .4, **SMILE},
  wear=[(cl('skirts01_cc0', 'toigo_long_full_skirt'), PRINT, dict(keep=1500)), (cl('shirts03_ccby', 'punkduck_v_neck_top'), TOP, dict(tint='grey', puff=.03)), (sh('elvs_flatshoe_plain1'), SHOE, dict(tint='grey', nokill=1)), (hr('afro01'), HAIR, dict(tint='grey', dens=1.2))] + face(brow='eyebrow004'),
  meta=dict(skins=[4, 5], hair='b', dress=1)),
 dict(name='w3', sex='f', age={'young': 1}, race={'caucasian': .6, 'asian': .4}, weight=.4, muscle=.55, tall=.62, face={**FEM, **SMILE},
  wear=[suit('female_casualsuit02', logo=FL, keep=2600), (sh('punkduck_comfortable_sneakers'), SHOE, dict(tint='grey')), (hr('ponytail01'), HAIR, dict(tint='grey', dens=.9, keep=1900))] + face(eye='green', brow='eyebrow006'),
  meta=dict(denim=1, skins=[1, 0, 6], hair='f')),
 dict(name='w4', sex='f', age={'young': .6, 'old': .4}, race={'caucasian': 1}, weight=.55, muscle=.45, tall=.5, face={**FEM, 'cheek/cheek-bones-incr': .4},
  wear=[(cl('dress01_cc0', 'toigo_shift_dress'), TOP, dict(tint='grey', keep=1800)), (sh('elvs_flatshoe_plain1'), SHOE, dict(tint='grey', nokill=1)), (hr('bob01'), HAIR, dict(tint='grey', dens=.9, keep=1700)), (cl('glasses01_cc0', 'spamrakuen_sagerfrogs_glasses_01'), KEEP, dict(solid=14, opaque=1, dens=.5, nokill=1))] + face(eye='brownlight', brow='eyebrow009'),
  meta=dict(skins=[2, 0, 2], hair='f', dress=1, shades=1)),
 dict(name='w5', sex='f', age={'young': .12, 'old': .88}, race={'caucasian': 1}, weight=.6, muscle=.4, tall=.4, face=SMILE,
  wear=[(cl('dress01_cc0', 'aethelraed_flapper_dress'), PRINT, dict(keep=2000)), (sh('elvs_flatshoe_bow1'), KEEP, dict(nokill=1)), ('hair02_ccby/hair/elvs_50s_updo', HAIR, dict(tint='grey', dens=.7, keep=1600)), (cl('glasses01_cc0', 'spamrakuen_tbm_glasses_frames_01'), LENS, dict(keep=400, dens=.4, nokill=1))] + face(eye='grey', brow='eyebrow002'),
  meta=dict(skins=[3], hair='g', dress=1, old=1)),
 dict(name='w6', sex='f', age={'young': 1}, race=MAG, weight=.48, muscle=.5, tall=.5, face={**FEM, 'nose/nose-hump-incr': .2, **SMILE},
  wear=[suit('female_casualsuit01', logo=FL, keep=2600), (sh('punkduck_kill_bill_shoes'), SHOE, dict(tint='grey')), (hr('long01'), HAIR, dict(tint='grey', dens=.9, keep=2000))] + face(brow='eyebrow005'),
  meta=dict(denim=1, skins=[1, 2, 6], hair='d')),
 dict(name='w7', sex='f', age={'young': .6, 'old': .4}, race={'african': .8, 'caucasian': .2}, weight=.8, muscle=.45, tall=.45, face=SMILE,
  wear=[(cl('pants01_cc0', 'toigo_wool_pants'), BOTTOM, dict(tint='grey')), (cl('shirts03_ccby', 'elvs_ruffle_sleeve_peasant_blouse_1'), PRINT, dict(puff=.05)), (sh('elvs_flatshoe_plain1'), SHOE, dict(tint='grey', nokill=1)), ('hair02_ccby/hair/elvs_micky_afro', HAIR, dict(tint='grey', dens=.6, keep=1500))] + face(brow='eyebrow004'),
  meta=dict(skins=[5, 4], hair='b')),
 dict(name='w8', sex='f', age={'young': .9, 'old': .1}, race={'caucasian': .85, 'asian': .15}, weight=.42, muscle=.5, tall=.5, face={**FEM, **SMILE},
  wear=[suit('female_elegantsuit01', top='tee', bottom='tee', keep=2400), (sh('elvs_flatshoe_plain1'), SHOE, dict(tint='grey', nokill=1)), (hr('ponytail01'), HAIR, dict(tint='grey', dens=.9, keep=1900))] + face(eye='green', brow='eyebrow007'),
  meta=dict(skins=[1, 0], hair='d', dress=1)),
 dict(name='m1', sex='m', age={'young': 1}, race={'caucasian': 1}, weight=.45, muscle=.55, tall=.55, face={'chin/chin-width-incr': .3, **SMILE},
  wear=[suit('male_casualsuit06', logo=[(.18, .1, .32, .18), (.43, .1, .63, .22), (.7, .14, .76, .19)], keep=2600), (cl(S, 'shoes05'), KEEP, dict()), (hr('short01'), HAIR, dict(tint='grey', dens=1.2, keep=1500))] + face(eye='blue', brow='eyebrow010', lash=None),
  meta=dict(denim=1, skins=[7, 8], hair='m')),
 dict(name='m2', sex='m', age={'young': 1}, race={'african': .9, 'caucasian': .1}, weight=.42, muscle=.65, tall=.45, face=SMILE,
  wear=[(cl('pants03_ccby', 'mindfront_male_swimming_trunks_01'), BOTTOM, dict(tint='fine')), (cl('shirts03_ccby', 'mindfront_tank_top_01'), TOP, dict(tint='grey', puff=.05)), (sh('punkduck_running_shoes_01'), SHOE, dict()), (hr('short04'), HAIR, dict(tint='grey', dens=1.2))] + face(brow='eyebrow011', lash=None),
  meta=dict(skins=[11, 12], hair='b')),
 dict(name='m3', sex='m', age={'young': .55, 'old': .45}, race={'caucasian': 1}, weight=.85, muscle=.5, tall=.5, face={'head/head-fat-incr': .4, **SMILE},
  wear=[(cl('pants03_ccby', 'mindfront_male_swimming_trunks_01'), BOTTOM, dict(tint='fine')), (cl('shirts01_cc0', 'namuhekam_male_polo_shirt'), TOP, dict(tint='grey', puff=.06, keep=1500)), (sh('punkduck_tennis_shoes'), KEEP, dict()), (hr('short04'), HAIR, dict(tint='grey', dens=1.2)), (cl('hats01_cc0', 'toigo_maga_hat'), SHOE, dict(tint='plain', dens=.5, keep=900))] + face(eye='bluegreen', brow='eyebrow012', lash=None),
  meta=dict(skins=[9, 9, 8], hair='m')),
 dict(name='m4', sex='m', age={'young': .1, 'old': .9}, race={'caucasian': 1}, weight=.5, muscle=.4, tall=.42, face={'nose/nose-scale-vert-incr': .3, **SMILE},
  wear=[suit('male_casualsuit03', top='soft', keep=2600), (cl(S, 'shoes01'), KEEP, dict()), (hr('short04'), HAIR, dict(tint='grey', dens=1.2)), (cl(S, 'fedora01'), LEATHER, dict(tint='plain', dens=.8, opaque=1))] + face(eye='blue', brow='eyebrow012', lash=None),
  meta=dict(denim=1, skins=[10], hair='g', old=1)),
 dict(name='m5', sex='m', age={'young': .9, 'old': .1}, race=MAG, weight=.52, muscle=.6, tall=.52, face={'nose/nose-hump-incr': .4, **SMILE},
  wear=[suit('male_casualsuit04', logo=ML, keep=2600), (cl(S, 'shoes06'), KEEP, dict()), (hr('short02'), HAIR, dict(tint='grey', dens=1.2)), (cl('glasses01_cc0', 'spamrakuen_sagerfrogs_glasses_01'), KEEP, dict(solid=14, opaque=1, dens=.5, nokill=1))] + face(brow='eyebrow011', lash=None),
  meta=dict(denim=1, skins=[8, 9], hair='d', shades=1)),
 dict(name='m6', sex='m', age={'young': .85, 'old': .15}, race={'caucasian': 1}, weight=.45, muscle=.5, tall=.55, face=SMILE,
  wear=[suit('male_casualsuit01', top='grey', bottom='grey', keep=3000, belt=.04), (cl(S, 'shoes04'), KEEP, dict()), (hr('short02'), HAIR, dict(tint='grey', dens=1.2))] + face(brow='eyebrow010', lash=None),
  meta=dict(skins=[7, 8, 9], hair='d', waiter=1)),
 dict(name='m7', sex='m', age={'young': .6, 'old': .4}, race={'asian': 1}, weight=.55, muscle=.45, tall=.45, face=SMILE,
  wear=[(cl('pants03_ccby', 'mindfront_male_swimming_trunks_01'), BOTTOM, dict(tint='fine')), (cl('shirts03_ccby', 'drednicolson_short-tail_camo_tee'), TOP, dict(tint='plain', puff=.06)), (cl(S, 'shoes05'), KEEP, dict()), (hr('short01'), HAIR, dict(tint='grey', dens=1.2, keep=1500))] + face(brow='eyebrow012', lash=None),
  meta=dict(skins=[13], hair='b')),
 dict(name='c1', sex='f', age={'child': 1}, race={'caucasian': .8, 'african': .2}, weight=.45, muscle=.5, tall=.5, face=SMILE,
  wear=[(cl('dress01_cc0', 'toigo_halter_dress_knee_length'), TOP, dict(tint='grey')), (sh('elvs_flatshoe_bow1'), SHOE, dict(tint='grey', nokill=1)), (hr('braid01'), HAIR, dict(tint='grey', dens=.9, keep=1700))] + face(eye='brownlight'),
  meta=dict(skins=[0, 1, 4], hair='f', dress=1, child=1)),
 dict(name='c2', sex='m', age={'child': 1}, race={'caucasian': .7, 'african': .3}, weight=.45, muscle=.5, tall=.5, face=SMILE,
  wear=[(cl('pants03_ccby', 'mindfront_male_swimming_trunks_01'), BOTTOM, dict(tint='fine')), (cl('shirts01_cc0', 'elvs_crude_t-shirt_male'), TOP, dict(tint='grey', puff=.04)), (sh('punkduck_running_shoes_01'), SHOE, dict()), (hr('short02'), HAIR, dict(tint='grey', dens=1.2))] + face(brow='eyebrow006', lash=None),
  meta=dict(skins=[0, 1, 6], hair='m', child=1)),
]
