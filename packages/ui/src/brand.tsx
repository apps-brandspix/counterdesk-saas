'use client';

import React, { useId } from 'react';

export type BrandTone = 'light' | 'dark' | 'burgundy' | 'auto';
export type BrandSize = 'sm' | 'md' | 'lg';
export type BrandLayout = 'stacked' | 'horizontal';
export type BrandMarkVariant =
  | 'app'
  | 'app-square'
  | 'light'
  | 'dark'
  | 'auto'
  | 'forest'
  | 'burgundy';

interface GlyphSpec {
  transform: string;
  d: string;
  role: 'primary' | 'accent' | 'subtext';
}

interface LockupPalette {
  cardFill: string;
  checkStroke: string;
  primary: string;
  accent: string;
  subtext: string;
}

const LIGHT_STACKED_PALETTE: LockupPalette = {
  cardFill: '#0B1B55',
  checkStroke: '#FFFFFF',
  primary: '#0B1B55',
  accent: '#4F74E8',
  subtext: '#0B1B55',
};

const DARK_STACKED_PALETTE: LockupPalette = {
  cardFill: '#FFFFFF',
  checkStroke: '#1B3A9A',
  primary: '#FFFFFF',
  accent: '#8FB0FF',
  subtext: '#FFFFFF',
};

const LIGHT_HORIZONTAL_PALETTE: LockupPalette = {
  cardFill: '#0B1B55',
  checkStroke: '#FFFFFF',
  primary: '#0B1B55',
  accent: '#4F74E8',
  subtext: '#4F74E8',
};

const DARK_HORIZONTAL_PALETTE: LockupPalette = {
  cardFill: '#FFFFFF',
  checkStroke: '#1B3A9A',
  primary: '#FFFFFF',
  accent: '#8FB0FF',
  subtext: '#8FB0FF',
};

/** Exact vector glyph data from assets/service_card/svg/1-stacked-transparent-*.svg */
const STACKED_GLYPHS: readonly GlyphSpec[] = [
  {
    transform: 'translate(106.34 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M42 210H224Q228 171 251.0 150.5Q274 130 311 130Q349 130 371.0 147.5Q393 165 393 196Q393 222 375.5 239.0Q358 256 332.5 267.0Q307 278 260 292Q192 313 149.0 334.0Q106 355 75.0 396.0Q44 437 44 503Q44 601 115.0 656.5Q186 712 300 712Q416 712 487.0 656.5Q558 601 563 502H378Q376 536 353.0 555.5Q330 575 294 575Q263 575 244.0 558.5Q225 542 225 511Q225 477 257.0 458.0Q289 439 357 417Q425 394 467.5 373.0Q510 352 541.0 312.0Q572 272 572 209Q572 149 541.5 100.0Q511 51 453.0 22.0Q395 -7 316 -7Q239 -7 178.0 18.0Q117 43 80.5 92.0Q44 141 42 210Z',
  },
  {
    transform: 'translate(180.14 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M585 238H198Q202 186 231.5 158.5Q261 131 304 131Q368 131 393 185H575Q561 130 524.5 86.0Q488 42 433.0 17.0Q378 -8 310 -8Q228 -8 164.0 27.0Q100 62 64.0 127.0Q28 192 28 279Q28 366 63.5 431.0Q99 496 163.0 531.0Q227 566 310 566Q391 566 454.0 532.0Q517 498 552.5 435.0Q588 372 588 288Q588 264 585 238ZM413 333Q413 377 383.0 403.0Q353 429 308 429Q265 429 235.5 404.0Q206 379 199 333Z',
  },
  {
    transform: 'translate(254.06 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M408 564V383H361Q297 383 265.0 355.5Q233 328 233 259V0H62V558H233V465Q263 511 308.0 537.5Q353 564 408 564Z',
  },
  {
    transform: 'translate(305.42 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M313 160 434 558H616L418 0H207L9 558H192Z',
  },
  {
    transform: 'translate(380.54 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M46 708Q46 748 74.5 774.5Q103 801 148 801Q192 801 220.5 774.5Q249 748 249 708Q249 669 220.5 642.5Q192 616 148 616Q103 616 74.5 642.5Q46 669 46 708ZM233 558V0H62V558Z',
  },
  {
    transform: 'translate(415.94 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M308 566Q413 566 483.5 511.0Q554 456 576 356H394Q371 420 305 420Q258 420 230.0 383.5Q202 347 202 279Q202 211 230.0 174.5Q258 138 305 138Q371 138 394 202H576Q554 104 483.0 48.0Q412 -8 308 -8Q226 -8 162.5 27.0Q99 62 63.5 127.0Q28 192 28 279Q28 366 63.5 431.0Q99 496 162.5 531.0Q226 566 308 566Z',
  },
  {
    transform: 'translate(488.54 710) scale(0.12 -0.12)',
    role: 'primary',
    d: 'M585 238H198Q202 186 231.5 158.5Q261 131 304 131Q368 131 393 185H575Q561 130 524.5 86.0Q488 42 433.0 17.0Q378 -8 310 -8Q228 -8 164.0 27.0Q100 62 64.0 127.0Q28 192 28 279Q28 366 63.5 431.0Q99 496 163.0 531.0Q227 566 310 566Q391 566 454.0 532.0Q517 498 552.5 435.0Q588 372 588 288Q588 264 585 238ZM413 333Q413 377 383.0 403.0Q353 429 308 429Q265 429 235.5 404.0Q206 379 199 333Z',
  },
  {
    transform: 'translate(587.90 710) scale(0.12 -0.12)',
    role: 'accent',
    d: 'M386 710Q511 710 600.0 644.0Q689 578 719 464H531Q510 508 471.5 531.0Q433 554 384 554Q305 554 256.0 499.0Q207 444 207 352Q207 260 256.0 205.0Q305 150 384 150Q433 150 471.5 173.0Q510 196 531 240H719Q689 126 600.0 60.5Q511 -5 386 -5Q284 -5 203.5 40.5Q123 86 78.0 167.0Q33 248 33 352Q33 456 78.0 537.5Q123 619 203.5 664.5Q284 710 386 710Z',
  },
  {
    transform: 'translate(679.34 710) scale(0.12 -0.12)',
    role: 'accent',
    d: 'M274 566Q333 566 377.5 542.0Q422 518 446 479V558H617V0H446V79Q421 40 376.5 16.0Q332 -8 273 -8Q205 -8 149.0 27.5Q93 63 60.5 128.5Q28 194 28 280Q28 366 60.5 431.0Q93 496 149.0 531.0Q205 566 274 566ZM324 417Q273 417 237.5 380.5Q202 344 202 280Q202 216 237.5 178.5Q273 141 324 141Q375 141 410.5 178.0Q446 215 446 279Q446 343 410.5 380.0Q375 417 324 417Z',
  },
  {
    transform: 'translate(760.82 710) scale(0.12 -0.12)',
    role: 'accent',
    d: 'M408 564V383H361Q297 383 265.0 355.5Q233 328 233 259V0H62V558H233V465Q263 511 308.0 537.5Q353 564 408 564Z',
  },
  {
    transform: 'translate(812.18 710) scale(0.12 -0.12)',
    role: 'accent',
    d: 'M274 566Q329 566 374.5 543.0Q420 520 446 481V740H617V0H446V80Q422 40 377.5 16.0Q333 -8 274 -8Q205 -8 149.0 27.5Q93 63 60.5 128.5Q28 194 28 280Q28 366 60.5 431.0Q93 496 149.0 531.0Q205 566 274 566ZM324 417Q273 417 237.5 380.5Q202 344 202 280Q202 216 237.5 178.5Q273 141 324 141Q375 141 410.5 178.0Q446 215 446 279Q446 343 410.5 380.0Q375 417 324 417Z',
  },
  {
    transform: 'translate(345.66 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M381 560Q454 560 513.0 525.0Q572 490 606.0 425.5Q640 361 640 278Q640 195 606.0 129.5Q572 64 512.5 27.5Q453 -9 381 -9Q317 -9 267.5 16.0Q218 41 189 80V0H75V740H189V469Q218 509 268.5 534.5Q319 560 381 560ZM356 461Q313 461 274.5 439.0Q236 417 212.5 375.0Q189 333 189 276Q189 219 212.5 176.5Q236 134 274.5 112.0Q313 90 356 90Q400 90 438.5 112.5Q477 135 500.5 178.0Q524 221 524 278Q524 335 500.5 376.5Q477 418 438.5 439.5Q400 461 356 461Z',
  },
  {
    transform: 'translate(378.20 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M571 551 233 -259H115L227 9L10 551H137L292 131L453 551Z',
  },
  {
    transform: 'translate(418.62 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M581 187Q581 134 553.5 91.5Q526 49 474.0 24.5Q422 0 353 0H75V695H340Q411 695 462.0 671.0Q513 647 539.0 606.5Q565 566 565 516Q565 456 533.0 416.0Q501 376 447 357Q503 347 542.0 298.0Q581 249 581 187ZM189 403H330Q386 403 417.5 428.5Q449 454 449 502Q449 549 417.5 575.5Q386 602 330 602H189ZM467 199Q467 250 432.0 280.0Q397 310 339 310H189V93H343Q401 93 434.0 121.0Q467 149 467 199Z',
  },
  {
    transform: 'translate(448.86 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M354 560V442H325Q258 442 223.5 408.0Q189 374 189 290V0H75V551H189V471Q214 513 255.5 536.5Q297 560 354 560Z',
  },
  {
    transform: 'translate(467.29 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M297 560Q362 560 410.5 534.5Q459 509 488 471V551H603V0H488V82Q459 43 409.0 17.0Q359 -9 295 -9Q224 -9 165.0 27.5Q106 64 71.5 129.5Q37 195 37 278Q37 361 71.5 425.0Q106 489 165.5 524.5Q225 560 297 560ZM321 461Q277 461 239.0 439.5Q201 418 177.5 376.5Q154 335 154 278Q154 221 177.5 178.0Q201 135 239.5 112.5Q278 90 321 90Q365 90 403.0 112.0Q441 134 464.5 176.5Q488 219 488 276Q488 333 464.5 375.0Q441 417 403.0 439.0Q365 461 321 461Z',
  },
  {
    transform: 'translate(499.83 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M579 325V0H466V308Q466 382 429.0 421.5Q392 461 328 461Q264 461 226.5 421.5Q189 382 189 308V0H75V551H189V488Q217 522 260.5 541.0Q304 560 353 560Q418 560 469.5 533.0Q521 506 550.0 453.0Q579 400 579 325Z',
  },
  {
    transform: 'translate(530.98 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M298 560Q352 560 404.5 536.5Q457 513 488 474V740H603V0H488V83Q460 43 410.5 17.0Q361 -9 297 -9Q225 -9 165.5 27.5Q106 64 71.5 129.5Q37 195 37 278Q37 361 71.5 425.0Q106 489 165.5 524.5Q225 560 298 560ZM321 461Q277 461 239.0 439.5Q201 418 177.5 376.5Q154 335 154 278Q154 221 177.5 178.0Q201 135 239.5 112.5Q278 90 321 90Q365 90 403.0 112.0Q441 134 464.5 176.5Q488 219 488 276Q488 333 464.5 375.0Q441 417 403.0 439.0Q365 461 321 461Z',
  },
  {
    transform: 'translate(563.53 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M45 169H163Q166 134 196.5 110.5Q227 87 273 87Q321 87 347.5 105.5Q374 124 374 153Q374 184 344.5 199.0Q315 214 251 232Q189 249 150.0 265.0Q111 281 82.5 314.0Q54 347 54 401Q54 445 80.0 481.5Q106 518 154.5 539.0Q203 560 266 560Q360 560 417.5 512.5Q475 465 479 383H365Q362 420 335.0 442.0Q308 464 262 464Q217 464 193.0 447.0Q169 430 169 402Q169 380 185.0 365.0Q201 350 224.0 341.5Q247 333 292 320Q352 304 390.5 287.5Q429 271 457.0 239.0Q485 207 486 154Q486 107 460.0 70.0Q434 33 386.5 12.0Q339 -9 275 -9Q210 -9 158.5 14.5Q107 38 77.0 78.5Q47 119 45 169Z',
  },
  {
    transform: 'translate(589.16 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M315 282H189V0H75V695H315Q395 695 450.5 667.5Q506 640 533.5 593.0Q561 546 561 488Q561 435 536.0 388.0Q511 341 456.0 311.5Q401 282 315 282ZM444 488Q444 602 315 602H189V375H315Q380 375 412.0 404.5Q444 434 444 488Z',
  },
  {
    transform: 'translate(617.72 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M60 697Q60 728 81.0 749.0Q102 770 133 770Q163 770 184.0 749.0Q205 728 205 697Q205 666 184.0 645.0Q163 624 133 624Q102 624 81.0 645.0Q60 666 60 697ZM189 551V0H75V551Z',
  },
  {
    transform: 'translate(630.39 795) scale(0.048 -0.048)',
    role: 'subtext',
    d: 'M311 279 489 0H360L241 187L129 0H10L188 271L10 551H139L258 364L370 551H489Z',
  },
];

/** Exact vector glyph data from assets/service_card/svg/2-horizontal-transparent-*.svg */
const HORIZONTAL_GLYPHS: readonly GlyphSpec[] = [
  {
    transform: 'translate(330.00 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M42 210H224Q228 171 251.0 150.5Q274 130 311 130Q349 130 371.0 147.5Q393 165 393 196Q393 222 375.5 239.0Q358 256 332.5 267.0Q307 278 260 292Q192 313 149.0 334.0Q106 355 75.0 396.0Q44 437 44 503Q44 601 115.0 656.5Q186 712 300 712Q416 712 487.0 656.5Q558 601 563 502H378Q376 536 353.0 555.5Q330 575 294 575Q263 575 244.0 558.5Q225 542 225 511Q225 477 257.0 458.0Q289 439 357 417Q425 394 467.5 373.0Q510 352 541.0 312.0Q572 272 572 209Q572 149 541.5 100.0Q511 51 453.0 22.0Q395 -7 316 -7Q239 -7 178.0 18.0Q117 43 80.5 92.0Q44 141 42 210Z',
  },
  {
    transform: 'translate(409.95 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M585 238H198Q202 186 231.5 158.5Q261 131 304 131Q368 131 393 185H575Q561 130 524.5 86.0Q488 42 433.0 17.0Q378 -8 310 -8Q228 -8 164.0 27.0Q100 62 64.0 127.0Q28 192 28 279Q28 366 63.5 431.0Q99 496 163.0 531.0Q227 566 310 566Q391 566 454.0 532.0Q517 498 552.5 435.0Q588 372 588 288Q588 264 585 238ZM413 333Q413 377 383.0 403.0Q353 429 308 429Q265 429 235.5 404.0Q206 379 199 333Z',
  },
  {
    transform: 'translate(490.03 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M408 564V383H361Q297 383 265.0 355.5Q233 328 233 259V0H62V558H233V465Q263 511 308.0 537.5Q353 564 408 564Z',
  },
  {
    transform: 'translate(545.67 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M313 160 434 558H616L418 0H207L9 558H192Z',
  },
  {
    transform: 'translate(627.05 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M46 708Q46 748 74.5 774.5Q103 801 148 801Q192 801 220.5 774.5Q249 748 249 708Q249 669 220.5 642.5Q192 616 148 616Q103 616 74.5 642.5Q46 669 46 708ZM233 558V0H62V558Z',
  },
  {
    transform: 'translate(665.40 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M308 566Q413 566 483.5 511.0Q554 456 576 356H394Q371 420 305 420Q258 420 230.0 383.5Q202 347 202 279Q202 211 230.0 174.5Q258 138 305 138Q371 138 394 202H576Q554 104 483.0 48.0Q412 -8 308 -8Q226 -8 162.5 27.0Q99 62 63.5 127.0Q28 192 28 279Q28 366 63.5 431.0Q99 496 162.5 531.0Q226 566 308 566Z',
  },
  {
    transform: 'translate(744.05 180) scale(0.13 -0.13)',
    role: 'primary',
    d: 'M585 238H198Q202 186 231.5 158.5Q261 131 304 131Q368 131 393 185H575Q561 130 524.5 86.0Q488 42 433.0 17.0Q378 -8 310 -8Q228 -8 164.0 27.0Q100 62 64.0 127.0Q28 192 28 279Q28 366 63.5 431.0Q99 496 163.0 531.0Q227 566 310 566Q391 566 454.0 532.0Q517 498 552.5 435.0Q588 372 588 288Q588 264 585 238ZM413 333Q413 377 383.0 403.0Q353 429 308 429Q265 429 235.5 404.0Q206 379 199 333Z',
  },
  {
    transform: 'translate(851.69 180) scale(0.13 -0.13)',
    role: 'accent',
    d: 'M386 710Q511 710 600.0 644.0Q689 578 719 464H531Q510 508 471.5 531.0Q433 554 384 554Q305 554 256.0 499.0Q207 444 207 352Q207 260 256.0 205.0Q305 150 384 150Q433 150 471.5 173.0Q510 196 531 240H719Q689 126 600.0 60.5Q511 -5 386 -5Q284 -5 203.5 40.5Q123 86 78.0 167.0Q33 248 33 352Q33 456 78.0 537.5Q123 619 203.5 664.5Q284 710 386 710Z',
  },
  {
    transform: 'translate(950.75 180) scale(0.13 -0.13)',
    role: 'accent',
    d: 'M274 566Q333 566 377.5 542.0Q422 518 446 479V558H617V0H446V79Q421 40 376.5 16.0Q332 -8 273 -8Q205 -8 149.0 27.5Q93 63 60.5 128.5Q28 194 28 280Q28 366 60.5 431.0Q93 496 149.0 531.0Q205 566 274 566ZM324 417Q273 417 237.5 380.5Q202 344 202 280Q202 216 237.5 178.5Q273 141 324 141Q375 141 410.5 178.0Q446 215 446 279Q446 343 410.5 380.0Q375 417 324 417Z',
  },
  {
    transform: 'translate(1039.02 180) scale(0.13 -0.13)',
    role: 'accent',
    d: 'M408 564V383H361Q297 383 265.0 355.5Q233 328 233 259V0H62V558H233V465Q263 511 308.0 537.5Q353 564 408 564Z',
  },
  {
    transform: 'translate(1094.66 180) scale(0.13 -0.13)',
    role: 'accent',
    d: 'M274 566Q329 566 374.5 543.0Q420 520 446 481V740H617V0H446V80Q422 40 377.5 16.0Q333 -8 274 -8Q205 -8 149.0 27.5Q93 63 60.5 128.5Q28 194 28 280Q28 366 60.5 431.0Q93 496 149.0 531.0Q205 566 274 566ZM324 417Q273 417 237.5 380.5Q202 344 202 280Q202 216 237.5 178.5Q273 141 324 141Q375 141 410.5 178.0Q446 215 446 279Q446 343 410.5 380.0Q375 417 324 417Z',
  },
  {
    transform: 'translate(887.10 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M381 560Q454 560 513.0 525.0Q572 490 606.0 425.5Q640 361 640 278Q640 195 606.0 129.5Q572 64 512.5 27.5Q453 -9 381 -9Q317 -9 267.5 16.0Q218 41 189 80V0H75V740H189V469Q218 509 268.5 534.5Q319 560 381 560ZM356 461Q313 461 274.5 439.0Q236 417 212.5 375.0Q189 333 189 276Q189 219 212.5 176.5Q236 134 274.5 112.0Q313 90 356 90Q400 90 438.5 112.5Q477 135 500.5 178.0Q524 221 524 278Q524 335 500.5 376.5Q477 418 438.5 439.5Q400 461 356 461Z',
  },
  {
    transform: 'translate(918.29 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M571 551 233 -259H115L227 9L10 551H137L292 131L453 551Z',
  },
  {
    transform: 'translate(957.02 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M581 187Q581 134 553.5 91.5Q526 49 474.0 24.5Q422 0 353 0H75V695H340Q411 695 462.0 671.0Q513 647 539.0 606.5Q565 566 565 516Q565 456 533.0 416.0Q501 376 447 357Q503 347 542.0 298.0Q581 249 581 187ZM189 403H330Q386 403 417.5 428.5Q449 454 449 502Q449 549 417.5 575.5Q386 602 330 602H189ZM467 199Q467 250 432.0 280.0Q397 310 339 310H189V93H343Q401 93 434.0 121.0Q467 149 467 199Z',
  },
  {
    transform: 'translate(986.00 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M354 560V442H325Q258 442 223.5 408.0Q189 374 189 290V0H75V551H189V471Q214 513 255.5 536.5Q297 560 354 560Z',
  },
  {
    transform: 'translate(1003.67 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M297 560Q362 560 410.5 534.5Q459 509 488 471V551H603V0H488V82Q459 43 409.0 17.0Q359 -9 295 -9Q224 -9 165.0 27.5Q106 64 71.5 129.5Q37 195 37 278Q37 361 71.5 425.0Q106 489 165.5 524.5Q225 560 297 560ZM321 461Q277 461 239.0 439.5Q201 418 177.5 376.5Q154 335 154 278Q154 221 177.5 178.0Q201 135 239.5 112.5Q278 90 321 90Q365 90 403.0 112.0Q441 134 464.5 176.5Q488 219 488 276Q488 333 464.5 375.0Q441 417 403.0 439.0Q365 461 321 461Z',
  },
  {
    transform: 'translate(1034.86 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M579 325V0H466V308Q466 382 429.0 421.5Q392 461 328 461Q264 461 226.5 421.5Q189 382 189 308V0H75V551H189V488Q217 522 260.5 541.0Q304 560 353 560Q418 560 469.5 533.0Q521 506 550.0 453.0Q579 400 579 325Z',
  },
  {
    transform: 'translate(1064.71 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M298 560Q352 560 404.5 536.5Q457 513 488 474V740H603V0H488V83Q460 43 410.5 17.0Q361 -9 297 -9Q225 -9 165.5 27.5Q106 64 71.5 129.5Q37 195 37 278Q37 361 71.5 425.0Q106 489 165.5 524.5Q225 560 298 560ZM321 461Q277 461 239.0 439.5Q201 418 177.5 376.5Q154 335 154 278Q154 221 177.5 178.0Q201 135 239.5 112.5Q278 90 321 90Q365 90 403.0 112.0Q441 134 464.5 176.5Q488 219 488 276Q488 333 464.5 375.0Q441 417 403.0 439.0Q365 461 321 461Z',
  },
  {
    transform: 'translate(1095.90 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M45 169H163Q166 134 196.5 110.5Q227 87 273 87Q321 87 347.5 105.5Q374 124 374 153Q374 184 344.5 199.0Q315 214 251 232Q189 249 150.0 265.0Q111 281 82.5 314.0Q54 347 54 401Q54 445 80.0 481.5Q106 518 154.5 539.0Q203 560 266 560Q360 560 417.5 512.5Q475 465 479 383H365Q362 420 335.0 442.0Q308 464 262 464Q217 464 193.0 447.0Q169 430 169 402Q169 380 185.0 365.0Q201 350 224.0 341.5Q247 333 292 320Q352 304 390.5 287.5Q429 271 457.0 239.0Q485 207 486 154Q486 107 460.0 70.0Q434 33 386.5 12.0Q339 -9 275 -9Q210 -9 158.5 14.5Q107 38 77.0 78.5Q47 119 45 169Z',
  },
  {
    transform: 'translate(1120.46 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M315 282H189V0H75V695H315Q395 695 450.5 667.5Q506 640 533.5 593.0Q561 546 561 488Q561 435 536.0 388.0Q511 341 456.0 311.5Q401 282 315 282ZM444 488Q444 602 315 602H189V375H315Q380 375 412.0 404.5Q444 434 444 488Z',
  },
  {
    transform: 'translate(1147.83 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M60 697Q60 728 81.0 749.0Q102 770 133 770Q163 770 184.0 749.0Q205 728 205 697Q205 666 184.0 645.0Q163 624 133 624Q102 624 81.0 645.0Q60 666 60 697ZM189 551V0H75V551Z',
  },
  {
    transform: 'translate(1159.98 250) scale(0.046 -0.046)',
    role: 'subtext',
    d: 'M311 279 489 0H360L241 187L129 0H10L188 271L10 551H139L258 364L370 551H489Z',
  },
];

function CardSymbolGroup({
  transform,
  cardFill,
  checkStroke,
  accent,
}: {
  transform: string;
  cardFill: string;
  checkStroke: string;
  accent: string;
}) {
  return (
    <g transform={transform}>
      <rect x="12" y="20" width="166" height="130" rx="22" fill={cardFill} />
      <path
        d="M42 68l10 10 19-20"
        fill="none"
        stroke={checkStroke}
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="86" y="64" width="66" height="12" rx="6" fill={checkStroke} />
      <path
        d="M42 112l10 10 19-20"
        fill="none"
        stroke={checkStroke}
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="86" y="108" width="66" height="12" rx="6" fill={checkStroke} />
      <rect x="157" y="7" width="36" height="36" rx="9" fill={accent} />
    </g>
  );
}

function renderGlyphs(glyphs: readonly GlyphSpec[], palette: LockupPalette) {
  return glyphs.map((glyph, index) => (
    <path
      key={index}
      transform={glyph.transform}
      fill={palette[glyph.role]}
      d={glyph.d}
    />
  ));
}

function SingleMarkSvg({
  mode,
  className,
}: {
  mode: 'app' | 'app-square' | 'light' | 'dark';
  className?: string;
}) {
  const rawId = useId();
  const gradId = `sc-grad-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  if (mode === 'app' || mode === 'app-square') {
    return (
      <svg
        viewBox="0 0 1024 1024"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={className}
      >
        <defs>
          <radialGradient id={gradId} cx="35%" cy="28%" r="90%">
            <stop stopColor="#1B3A9A" />
            <stop offset="1" stopColor="#07123D" />
          </radialGradient>
        </defs>
        <rect
          width="1024"
          height="1024"
          rx={mode === 'app' ? '224' : '0'}
          fill={`url(#${gradId})`}
        />
        <CardSymbolGroup
          transform="translate(122 197) scale(3.9)"
          cardFill="#FFFFFF"
          checkStroke="#1B3A9A"
          accent="#8FB0FF"
        />
      </svg>
    );
  }

  const isLightSurface = mode === 'light';
  return (
    <svg
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <CardSymbolGroup
        transform="translate(0 18) scale(1)"
        cardFill={isLightSurface ? '#0B1B55' : '#FFFFFF'}
        checkStroke={isLightSurface ? '#FFFFFF' : '#1B3A9A'}
        accent={isLightSurface ? '#4F74E8' : '#8FB0FF'}
      />
    </svg>
  );
}

/**
 * Official Service Card vector emblem (`assets/service_card/svg`).
 * Supports rounded app-icon tiles (`app`), square tiles (`app-square`),
 * and transparent light/dark/auto variants.
 */
export function ServiceCardMark({
  variant = 'app',
  className = 'h-8 w-8',
}: {
  variant?: BrandMarkVariant;
  className?: string;
}) {
  if (variant === 'auto') {
    return (
      <>
        <SingleMarkSvg mode="light" className={`${className} dark:hidden`} />
        <SingleMarkSvg mode="dark" className={`${className} hidden dark:block`} />
      </>
    );
  }

  const resolvedMode =
    variant === 'forest'
      ? 'app'
      : variant === 'burgundy'
        ? 'dark'
        : variant;

  return <SingleMarkSvg mode={resolvedMode} className={className} />;
}

function LockupSvg({
  layout,
  surface,
  className,
}: {
  layout: BrandLayout;
  surface: 'light' | 'dark';
  className: string;
}) {
  if (layout === 'stacked') {
    const palette =
      surface === 'light' ? LIGHT_STACKED_PALETTE : DARK_STACKED_PALETTE;
    return (
      <svg
        viewBox="80 140 840 695"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={className}
      >
        <CardSymbolGroup
          transform="translate(275 150) scale(2.25)"
          cardFill={palette.cardFill}
          checkStroke={palette.checkStroke}
          accent={palette.accent}
        />
        {renderGlyphs(STACKED_GLYPHS, palette)}
      </svg>
    );
  }

  const palette =
    surface === 'light' ? LIGHT_HORIZONTAL_PALETTE : DARK_HORIZONTAL_PALETTE;
  return (
    <svg
      viewBox="24 24 1194 272"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <CardSymbolGroup
        transform="translate(50 40) scale(1.45)"
        cardFill={palette.cardFill}
        checkStroke={palette.checkStroke}
        accent={palette.accent}
      />
      {renderGlyphs(HORIZONTAL_GLYPHS, palette)}
    </svg>
  );
}

/**
 * Official Service Card by BrandsPix brand lockup (`stacked` or `horizontal`)
 * with automatic or explicit light/dark contrast switching.
 */
export function ServiceCardLogo({
  size = 'md',
  tone = 'auto',
  layout = 'horizontal',
  realm,
  align = 'left',
  className = '',
}: {
  size?: BrandSize;
  tone?: BrandTone;
  layout?: BrandLayout;
  showMark?: boolean;
  realm?: string;
  align?: 'left' | 'center';
  className?: string;
}) {
  const heightClass =
    layout === 'stacked'
      ? size === 'lg'
        ? 'h-36 sm:h-40 w-auto'
        : size === 'sm'
          ? 'h-20 w-auto'
          : 'h-28 w-auto'
      : size === 'lg'
        ? 'h-12 sm:h-14 w-auto'
        : size === 'sm'
          ? 'h-8 sm:h-9 w-auto'
          : 'h-10 sm:h-11 w-auto';

  const realmClass =
    tone === 'burgundy' || tone === 'dark'
      ? 'bg-white/15 text-[var(--cd-accent-soft,#BFD4FF)] border border-white/20'
      : tone === 'light'
        ? 'bg-[#EEF3FF] text-[#1B3A9A] border border-[#C7D7FE]'
        : 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)] border border-[var(--cd-border-strong)] dark:bg-white/12 dark:text-[#DCE7FF] dark:border-white/20';

  const containerDirection =
    layout === 'stacked' ? 'flex-col' : 'flex-wrap items-center';

  const containerAlign =
    align === 'center'
      ? layout === 'stacked'
        ? 'items-center text-center'
        : 'justify-center'
      : layout === 'stacked'
        ? 'items-start'
        : 'justify-start';

  return (
    <div
      className={`inline-flex ${containerDirection} gap-2.5 ${containerAlign} ${className}`}
    >
      <span className="sr-only">ServiceCard</span>
      <span className="sr-only">by BrandsPix</span>
      {tone === 'auto' ? (
        <>
          <LockupSvg
            layout={layout}
            surface="light"
            className={`${heightClass} dark:hidden`}
          />
          <LockupSvg
            layout={layout}
            surface="dark"
            className={`${heightClass} hidden dark:block`}
          />
        </>
      ) : (
        <LockupSvg
          layout={layout}
          surface={tone === 'light' ? 'light' : 'dark'}
          className={heightClass}
        />
      )}

      {realm ? (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${realmClass}`}
        >
          {realm}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Official BrandsPix publisher attribution badge using clean client-provided
 * navy tile assets (`/brand/brandspix-mark.jpg` and `/brand/brandspix-badge.jpg`).
 */
export function BrandsPixAttribution({
  variant = 'inline',
  tone = 'auto',
  subtitle = 'Appointments, service cards & WhatsApp updates',
  className = '',
}: {
  variant?: 'inline' | 'card';
  tone?: 'light' | 'dark' | 'auto';
  subtitle?: string;
  className?: string;
}) {
  if (variant === 'card') {
    const surfaceClass =
      tone === 'dark'
        ? 'border-white/15 bg-white/5 text-white'
        : tone === 'light'
          ? 'border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[var(--cd-text)]'
          : 'border-[var(--cd-border)] bg-[var(--cd-surface-subtle)] text-[var(--cd-text)]';

    const mutedClass =
      tone === 'dark' ? 'text-white/70' : 'text-[var(--cd-text-muted)]';

    return (
      <div
        className={`flex items-center gap-3.5 rounded-2xl border px-4 py-3 ${surfaceClass} ${className}`}
      >
        <img
          src="/brand/brandspix-badge.jpg"
          alt="BrandsPix"
          width={48}
          height={48}
          className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-black/10 dark:ring-white/20"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">
            Service Card · Powered by BrandsPix
          </p>
          <p className={`mt-0.5 text-xs leading-snug ${mutedClass}`}>
            {subtitle}
          </p>
        </div>
      </div>
    );
  }

  const textClass =
    tone === 'dark'
      ? 'text-white/85'
      : 'text-[var(--cd-text-muted)] dark:text-[var(--cd-text-muted)]';

  return (
    <span className={`inline-flex items-center gap-2 text-xs ${textClass} ${className}`}>
      <img
        src="/brand/brandspix-mark.jpg"
        alt="BrandsPix"
        width={18}
        height={18}
        className="h-[18px] w-[18px] shrink-0 rounded-[5px] object-cover ring-1 ring-black/10 dark:ring-white/25"
      />
      <span>by BrandsPix</span>
    </span>
  );
}
