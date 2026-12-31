/* Shared 16-unit sprite grid. All canvas coordinates start at the top left. */
function PixelTheme(c, level = 1, tick = 0) {
    const K = "#080f20",
        D = "#182441",
        S = "#34496c",
        B = "#7087a5",
        I = "#fff3d6",
        G = "#bafa38",
        Y = "#ffca37",
        R = "#ff604b",
        A = "#4ceaff",
        P = "#c396ff",
        O = "#ff882e",
        W = "#ffffff",
        H = "#869bbb",
        J = "#40577b";
    function r(x, y, w, h, col) {
        c.fillStyle = col;
        c.fillRect(Math.round(x), Math.round(y), w, h);
    }
    function l(x, y, x2, y2, col, w = 1) {
        let n = Math.max(Math.abs(x2 - x), Math.abs(y2 - y), 1);
        for (let i = 0; i <= n; i++) r(x + ((x2 - x) * i) / n, y + ((y2 - y) * i) / n, w, w, col);
    }
    function frame(x, y, w, h, col, bg) {
        r(x + 2, y, w - 4, h, col);
        r(x, y + 2, w, h - 4, col);
        r(x + 2, y + 2, w - 4, h - 4, bg);
    }
    function text(s, x, y, size = 16, col = I, al = "left") {
        c.fillStyle = col;
        c.font = "bold " + size + 'px "Microsoft YaHei",sans-serif';
        c.textAlign = al;
        c.textBaseline = "middle";
        c.fillText(s, x, y);
    }
    function ring(x, y, d, col, w = 1) {
        for (let i = 0; i < 128; i++)
            r(x + d * Math.cos(i * 0.04909), y + d * Math.sin(i * 0.04909), w, w, col);
    }
    function sprite(x, y, s, fn, rot = 0) {
        c.save();
        c.translate(x + s / 2, y + s / 2);
        c.rotate((rot * Math.PI) / 2);
        c.scale(s / 16, s / 16);
        c.translate(-8, -8);
        fn();
        c.restore();
    }
    function box(x, y, w, h, f, hi = I, lo = K) {
        r(x, y, w, h, K);
        r(x + 1, y + 1, w - 2, h - 2, lo);
        r(x + 1, y + 1, w - 2, h - 3, f);
        r(x + 1, y + 1, w - 2, 1, hi);
    }
    function bolt(x, y, q) {
        l(x + 4, y, x, y + 5, q, 2);
        r(x + 1, y + 5, 5, 1, q);
        l(x + 5, y + 5, x + 1, y + 10, q, 2);
    }
    function star(x, y, q) {
        r(x - 3, y, 7, 1, q);
        r(x, y - 3, 1, 7, q);
        r(x - 1, y - 1, 3, 3, q);
        r(x, y, 1, 1, W);
    }
    function flame(x, y, f) {
        for (let j = -3; j <= 3; j++) {
            let h = 9 - 2 * Math.abs(j) + ((f + j + 8) % 3);
            r(x + j, y - h, 1, h, "#cf3532");
            r(x + j, y - h + 2, 1, h - 2, O);
            if (Math.abs(j) < 2) r(x + j, y - h + 4, 1, h - 4, Y);
        }
    }
    function tile(t, f = 0, state = 0) {
        if (t === 1) {
            r(0, 0, 16, 16, "#482636");
            for (let y = 0; y < 16; y += 4)
                for (let x = 0; x < 16; x++) {
                    let a = (x + y) % 8;
                    if (a < 7) {
                        r(x, y, 1, 3, "#bb5340");
                        r(x, y, 1, 1, "#ffab69");
                        r(x, y + 1, 1, 1, "#e37850");
                    }
                }
            if (state) {
                l(10, 0, 6, 6, K, 2);
                l(7, 6, 10, 9, K, 2);
                l(10, 10, 5, 14, K, 2);
                l(6, 7, 2, 6, K);
            }
        }
        if (t === 2) {
            box(0, 0, 16, 16, "#7187a1", "#cadae2", "#394964");
            for (let i = 0; i < 3; i++) {
                l(2, 2 + i, 12, 12 + i, "#435775");
                l(12, 2 + i, 2, 12 + i, "#435775");
            }
            r(5, 5, 6, 6, "#97b2c2");
            r(6, 6, 4, 4, S);
            for (let x of [2, 12]) for (let y of [2, 12]) r(x, y, 2, 2, I);
        }
        if (t === 3 || t === 16) {
            let q = t === 3 ? R : A;
            box(2, 1, 12, 14, q, I, t === 3 ? "#972942" : "#125594");
            r(2, 2, 1, 11, K);
            r(13, 2, 1, 11, K);
            r(3, 4, 10, 1, K);
            r(3, 11, 10, 1, K);
            r(4, 5, 1, 6, W);
            if (t === 3) {
                r(7, 6, 2, 3, K);
                r(7, 10, 2, 1, K);
            } else {
                r(6, 7, 5, 1, D);
                l(7, 5, 9, 9, D);
                l(9, 5, 7, 9, D);
            }
        }
        if (t === 4 || t === 7) {
            for (let i = 0; i < 3; i++)
                for (let j = 0; j < 4; j++) {
                    let x = j * 4,
                        y = 5 + i * 5 - (j % 2);
                    r(x, y - 3, 4, 4, "#124941");
                    r(x + 1, y - 5, 2, 5, "#258153");
                    r(x + 1, y - 4, 1, 3, "#7cc849");
                    r(x + 3, y - 2, 1, 2, "#52ac54");
                }
            if (t === 7) {
                flame(5, 15, f);
                flame(11, 12, f + 1);
            }
        }
        if ([5, 6, 10].includes(t)) {
            r(0, 0, 16, 16, t === 6 ? "#75dbf5" : "#1553a2");
            for (let i = 0; i < 4; i++) {
                let x = (i * 7 + (t === 6 ? 0 : f)) % 12;
                r(x, i * 4 + 1, 5, 1, t === 6 ? W : "#279ddd");
                r(x + 1, i * 4, 2, 1, t === 6 ? A : "#60c9ef");
            }
            if (t === 6) {
                l(1, 11, 11, 1, W);
                l(5, 13, 12, 6, I, 2);
            }
            if (t === 10) {
                r(1, 0, 14, 16, K);
                for (let y = 0; y < 16; y += 4) {
                    r(1, y, 14, 3, "#b26a3d");
                    r(1, y, 14, 1, "#f6bb71");
                    for (let x of [2, 12]) r(x, y + 1, 2, 1, D);
                }
            }
        }
        if (t === 8 || t === 9) {
            let q = t === 8 ? Y : R;
            box(0, 0, 16, 16, S, q, K);
            r(2, 3, 12, 10, K);
            if (t === 8) {
                for (let j = 0; j < 5; j++) {
                    r(2 + j, 4 + j, 12 - j * 2, 2, q);
                }
                r(7, 4, 3, 7, I);
                r(6, 10, 4, 2, Y);
            } else {
                r(4, 4, 8, 6, q);
                r(5, 9, 6, 3, q);
                r(5, 6, 2, 2, K);
                r(9, 6, 2, 2, K);
                r(7, 10, 1, 2, K);
            }
        }
        if (t >= 11 && t <= 14)
            sprite(
                0,
                0,
                16,
                () => {
                    r(0, 0, 16, 16, K);
                    for (let x of [0, 13]) {
                        r(x, 0, 3, 16, J);
                        for (let y = 0; y < 16; y++) if ((y + f) % 4 === 0) r(x, y, 3, 1, B);
                    }
                    for (let y = -8; y < 25; y += 8)
                        for (let x = 0; x < 8; x++) {
                            let a = y + Math.abs(3.5 - x) - (f % 8);
                            for (let i = 0; i < 3; i++)
                                if (a + i >= 0 && a + i < 15) r(4 + x, a + i, 1, 1, i === 0 ? I : Y);
                        }
                },
                t - 11
            );
        if (t === 15) {
            r(1, 6, 14, 5, K);
            r(4, 3, 8, 11, K);
            r(3, 4, 10, 9, K);
            r(4, 5, 8, 6, state ? R : B);
            r(3, 8, 10, 3, S);
            r(6, 5, 4, 4, state ? W : R);
            r(3, 11, 2, 1, Y);
            r(11, 11, 2, 1, Y);
            if (state) ring(8, 8, 7, R);
        }
        if (t === 17 || t === 21) {
            box(1, 1, 14, 14, t === 17 ? Y : P, I, t === 17 ? O : "#603d99");
            if (t === 21) {
                r(3, 3, 10, 10, K);
                r(0, 5, 2, 6, I);
                r(14, 5, 2, 6, I);
            }
            bolt(5, 2, t === 17 ? K : P);
        }
        if (t >= 18 && t <= 20) {
            let q = [R, I, A][t - 18];
            box(1, 3, 14, 12, S, B, D);
            r(3, 5, 10, 8, K);
            r(4, 5, 8, 6, q);
            r(6, 0, 4, 8, K);
            r(7, 1, 2, 6, q);
            r(5, 9, 6, 1, D);
            r(6, 12, 4, 2, q);
        }
        if (t === 22) {
            box(0, 2, 16, 13, Y, I, O);
            for (let x of [3, 11]) r(x, 3, 2, 10, "#a45928");
            r(1, 7, 14, 2, K);
            r(6, 6, 4, 5, I);
            r(7, 7, 2, 2, K);
            if (f % 6 === 0) star(12, 3, W);
        }
    }
    // 0–4 players, 5–11 enemies, 12–13 bosses, 14–18 forms, 19 fusion.
    function tank(i, f = 0) {
        let q = [G, A, O, P, A, "#ff9263", R, R, O, "#fa7791", "#dd775b", R, R, P, O, A, R, G, Y, G][i],
            dark = i < 5 ? "#1f5154" : i < 14 ? "#812b40" : "#544278";
        if (i === 12 || i === 13) {
            for (let x of [0, 11]) {
                box(x, 2, 5, 13, i === 12 ? S : "#613883", q, D);
                for (let j = 4; j < 14; j += 3) r(x + 1, j, 3, 1, B);
                box(x + 1, 0, 3, 8, i === 12 ? R : x === 0 ? O : A, W, K);
            }
            box(3, 4, 10, 11, dark, q, K);
            box(4, 5, 8, 8, q, I, K);
            r(5, 7, 6, 4, K);
            for (let x of [2, 12]) {
                r(x - 1, 8, 3, 4, q);
                r(x - 1, 8, 3, 1, I);
            }
            r(4, 11, 8, 2, q);
            if (i === 12) {
                r(6, 7, 4, 3, I);
                r(6, 8, 1, 1, K);
                r(9, 8, 1, 1, K);
                r(7, 10, 2, 1, I);
                r(6, 13, 4, 1, O);
            } else {
                ring(8, 9, 3, A);
                star(8, 9, f % 4 < 2 ? Y : A);
                r(6, 2, 4, 3, A);
            }
            return;
        }
        let mech = i >= 14;
        for (let x of [1, 11]) {
            box(x, i === 15 ? 6 : 3, 4, i === 15 ? 7 : 12, mech ? q : J, B, D);
            for (let y = 5; y <= 12; y += 3) r(x + 1, y + (f % 2), 2, 1, mech ? dark : H);
        }
        box(3, 3, 10, 12, q, I, dark);
        r(5, 12, 6, 2, K);
        r(6, 13, 4, 1, i === 4 ? I : dark);
        if (mech) {
            for (let x of [0, 12]) {
                box(x, 3, 4, 6, q, I, dark);
                r(x + 1, 10, 2, 3, i === 15 ? A : K);
            }
            r(7, 12, 2, 4, K);
        }
        for (let a of [2, 11]) {
            r(a, 5, 3, 7, q);
            r(a, 5, 3, 1, I);
            r(a, 11, 3, 1, dark);
        }
        box(4, 5, 8, 7, q, I, dark);
        r(5, 9, 6, 2, q);
        r(6, 7, 4, 2, K);
        r(6, 7, 3, 1, I);
        let w = i === 9 ? 3 : i === 16 ? 6 : 4;
        if (![7, 10, 11, 14, 17, 18, 19].includes(i)) {
            let x = Math.floor(8 - w / 2);
            r(x, 0, w, 8, K);
            r(x + 1, 1, w - 2, 6, q);
            r(x + 1, 1, 1, 5, I);
        }
        switch (i) {
            case 1:
            case 15:
                for (let x of [1, 13]) {
                    r(x, 1, 2, 9, q);
                    r(x, 11, 2, 3, I);
                }
                r(6, 9, 4, 1, A);
                break;
            case 2:
            case 6:
                box(0, 1, 16, 5, i === 2 ? O : B, I, S);
                for (let x = 2; x <= 12; x += 4) r(x, 3, 2, 1, K);
                break;
            case 3:
                for (let x of [2, 12]) {
                    r(x, 1, 2, 6, P);
                    r(x - 1, 2, 4, 1, A);
                }
                break;
            case 5:
                r(2, 10, 2, 3, O);
                r(12, 10, 2, 3, O);
                break;
            case 7:
                box(3, 2, 10, 10, K, Y, D);
                r(6, 4, 4, 4, I);
                r(6, 6, 1, 1, K);
                r(9, 6, 1, 1, K);
                r(7, 8, 2, 2, I);
                star(10, 2, f % 2 ? Y : R);
                break;
            case 8:
                for (let x of [2, 11]) box(x, 6, 3, 8, R, Y, K);
                r(6, 0, 4, 2, Y);
                break;
            case 9:
                r(7, 0, 1, 8, R);
                r(10, 5, 3, 2, A);
                break;
            case 10:
                ring(8, 7, 4, I);
                ring(8, 7, 3, B);
                ring(8, 7, 2, K);
                r(7, 6, 3, 3, K);
                break;
            case 11:
            case 17:
                r(4, 4, 8, 8, I);
                r(7, 5, 2, 6, i === 11 ? R : "#168563");
                r(5, 7, 6, 2, i === 11 ? R : "#168563");
                if (i === 17) {
                    r(1, 0, 2, 6, Y);
                    r(12, 1, 4, 2, Y);
                }
                break;
            case 14:
            case 18:
            case 19:
                for (let x of [1, 12]) {
                    box(x, 0, 3, 8, i === 19 && x > 5 ? A : q, I, D);
                    if (i === 18) l(x, 8, x === 1 ? 0 : 14, 13, I, 2);
                }
                box(5, 2, 6, 7, i === 18 ? I : q, Y, D);
                r(6, 5, 4, 2, K);
                r(6, 5, 3, 1, A);
                if (i === 18) {
                    l(3, 1, 7, 4, Y);
                    l(8, 4, 12, 1, Y);
                }
                if (i === 19) r(8, 8, 7, 2, A);
                break;
            case 16:
                r(6, 1, 4, 3, K);
                r(7, 1, 2, 2, Y);
                break;
        }
    }
    // Rows follow WEAPONS_DATA.IDS. Columns are base, upgrade, A, B, awake A, awake B.
    function gun(i, j, f = 0) {
        let q = [Y, A, "#ff5889", O, "#54f1cd", "#91caff"][i],
            v = j > 3 ? Y : q;
        if (j > 3) {
            for (let k = 0; k < 3; k++) l(0, k * 4 + 4, 4, k * 4 + 2, "#9a6935");
            star(12, 3 + (f % 2), Y);
        }
        if (i === 0) {
            let n = [1, 2, 3, 1, 4, 1][j];
            for (let k = 0; k < n; k++) {
                let y = 8 + Math.floor((k - (n - 1) / 2) * 3);
                r(2, y - 1, 11, 3, K);
                r(3, y, 10, 1, v);
                r(9, y, 4, 1, I);
            }
            if (n === 1) {
                box(2, 5, j ? 6 : 10, 7, v, I, O);
                r(11, 7, 4, 3, I);
                if (j) r(8, 6, 8, 1, A);
            } else box(1, 4, 6, 10, S, v, K);
        }
        if (i === 1) {
            let d = [3, 4, 2, 5, 2, 5][j];
            if (j === 2 || j === 4) {
                for (let k = 0; k < (j === 4 ? 5 : 3); k++) {
                    let x = [4, 9, 12, 4, 10][k],
                        y = [11, 8, 4, 4, 13][k];
                    ring(x, y, 2, v);
                    r(x - 1, y - 1, 3, 3, q);
                }
            } else {
                l(0, 6, 4, 13, I);
                l(4, 13, 8, 8, I);
                for (let z = d; z >= 0; z--) ring(10, 8, z, z === d ? v : "#357acc");
                r(8, 6, 3, 2, I);
                if (j === 5) l(2, 11, 15, 5, Y);
            }
        }
        if (i === 2) {
            box(0, 5, 6, 7, S, q, D);
            for (let k = 0; k < [1, 2, 3, 1, 5, 1][j]; k++) {
                let e = [8, 4, 12, 1, 15][k];
                l(5, 8, 14, e, j === 4 ? [R, Y, G, A, P][k] : q, j === 3 || j === 5 ? 3 : 1);
            }
            if (j > 2) star(12, 9, v);
            if (j === 5) ring(10, 9, 5, Y);
        }
        if (i === 3) {
            if (j === 0) box(0, 6, 8, 5, S, I, D);
            if (j === 1) box(2, 5, 10, 9, R, Y, K);
            if (j === 3 || j === 5) l(0, 14, 10, 6, R, 3);
            if (j === 2 || j === 4) for (let x of [3, 8, 12]) flame(x, 14, f + x);
            else flame(10, 13, f);
            if (j === 5) ring(9, 8, 6, Y);
        }
        if (i === 4) {
            if (j === 0 || j === 1) box(1, 6, 6, 8, S, A, K);
            if (j === 2 || j === 4) {
                ring(8, 8, 6, v);
                ring(8, 8, 4, P);
                if (j === 4) r(0, 8, 16, 1, A);
            }
            if (j === 3) {
                for (let x of [2, 7, 12]) {
                    r(x, 6, 3, 3, A);
                    l(x, 7, x + 2, 3, W);
                }
            } else bolt(6, 2, q);
            if (j === 1 || j === 5) bolt(1, 4, v);
        }
        if (i === 5) {
            if (j === 3 || j === 5) {
                for (let x = 0; x < 14; x += 5) box(x, 9, 5, 6, A, W, S);
            }
            if (j === 1) l(0, 13, 12, 1, A, 3);
            else {
                for (let k = 0; k < 6; k++)
                    l(
                        8,
                        8,
                        8 + Math.round(6 * Math.cos(k * 1.047)),
                        8 + Math.round(6 * Math.sin(k * 1.047)),
                        q,
                        2
                    );
                if (j === 2 || j === 4) ring(8, 8, 7, v);
            }
            star(8, 8, W);
        }
    }
    function drop(i) {
        if (i === 2) {
            ring(8, 8, 6, Y);
            ring(8, 8, 5, O);
            star(8, 8, I);
        } else if (i === 1) bolt(5, 2, A);
        else {
            box(1, 3, 14, 11, I, W, B);
            r(7, 5, 2, 7, R);
            r(5, 7, 6, 2, R);
        }
    }
    const names = ["森林前哨", "沙漠基地", "钢铁工厂", "极寒要塞", "熔岩防线", "未来机械母舰"];
    const palette = [
        [
            "#233e38",
            "#29483e",
            "#375849",
            "#193731",
            "#97ed74",
            "#356580",
            "#87b8a1",
            "#ffde8c",
            "#3f7b6b",
            "#21504a",
            "#132e32",
            "#d78047",
            "#ffbd6a",
            "#864428"
        ],
        [
            "#8c5a43",
            "#966448",
            "#b17751",
            "#754c3d",
            "#ffce6a",
            "#bc5851",
            "#fbac59",
            "#ffe3a2",
            "#cd7140",
            "#8a4139",
            "#502e35",
            "#e59548",
            "#ffdf99",
            "#874230"
        ],
        [
            "#30394a",
            "#333e50",
            "#46556a",
            "#202b3b",
            "#ffab42",
            "#303250",
            "#e38c69",
            "#ffdc85",
            "#995b57",
            "#52394a",
            "#202337",
            "#ba5c42",
            "#fa9964",
            "#672e33"
        ],
        [
            "#53758f",
            "#587d97",
            "#82a2b5",
            "#435e7b",
            "#9ceaff",
            "#2f507e",
            "#7ac2d3",
            "#defffe",
            "#6599b7",
            "#355782",
            "#162e55",
            "#a0645d",
            "#ecd1a8",
            "#683f49"
        ],
        [
            "#382632",
            "#422936",
            "#58313a",
            "#271d2a",
            "#ff8250",
            "#4b2644",
            "#f36339",
            "#ffcc54",
            "#a84136",
            "#57253a",
            "#271a2e",
            "#a44636",
            "#fe914a",
            "#572334"
        ],
        [
            "#212245",
            "#272852",
            "#393c68",
            "#141935",
            "#bc99ff",
            "#0c1033",
            "#54448e",
            "#acffff",
            "#423874",
            "#282452",
            "#121436",
            "#845998",
            "#f5a3bc",
            "#452e66"
        ]
    ];
    const pal = () => palette[level - 1],
        accent = () => pal()[4];
    function ground(x, y) {
        let p = pal(),
            i = level - 1,
            a = (x * 97 + y * 59 + x * y * 41 + 17) % 127;
        r(0, 0, 16, 16, p[a % 3 ? 0 : 1]);
        let u = a % 10,
            v = (a * 17) % 12;
        if (i === 0) {
            r(u, v, 3, 1, p[3]);
            r(u + 2, v + 1, 2, 1, p[2]);
            if (a % 4 === 0) {
                r(u, v + 1, 1, 2, p[2]);
                r(u + 2, v, 1, 3, p[2]);
                r(u + 4, v + 1, 1, 2, p[2]);
            }
        }
        if (i === 1) {
            if (a % 3) {
                r(u, v, 5, 1, p[2]);
                r(u + 3, v + 1, 3, 1, p[2]);
            }
            r(14 - u, 14 - v, 2, 1, p[3]);
            if (a % 8 === 1) r(u, 13 - v, 1, 1, "#d39559");
        }
        if (i === 2 || i === 5) {
            if (x % 2 === 0) r(0, 0, 1, 16, p[3]);
            if (y % 2 === 0) r(0, 0, 16, 1, p[3]);
            r(2, 2, 1, 1, p[2]);
            if (i === 5 && a % 3 === 1) {
                l(0, 11, 5, 11, p[2]);
                l(5, 11, 10, 6, p[2]);
                r(10, 6, 6, 1, p[2]);
                r(10, 5, 2, 2, "#575695");
            }
            if (i === 2 && a % 7 === 0) for (let j = 3; j < 14; j += 3) r(5, j, 6, 1, p[3]);
        }
        if (i === 3) {
            r(u, v, 4, 1, p[2]);
            r(u + 3, v + 1, 2, 1, p[2]);
            r(14 - u, 14 - v, 1, 1, "#accece");
            if (a % 5 === 0) r(1, v, 2, 1, p[2]);
        }
        if (i === 4) {
            r(u, v, 4, 2, p[3]);
            r(13 - u, 14 - v, 2, 1, p[2]);
            if (a % 6 === 0) {
                l(2, 0, 8, 6, p[2]);
                l(8, 6, 5, 10, "#9a4435");
                l(5, 10, 12, 15, p[2]);
                r(6, 8, 1, 1, "#e8753a");
            }
        }
    }
    function themed(id, above) {
        let p = pal(),
            i = level - 1;
        if (id === 1) {
            r(0, 0, 16, 16, K);
            for (let j = 0; j < 16; j += 4)
                for (let k = 0; k < 16; k++) {
                    let b = (k + j) % 8;
                    if (b !== 7) {
                        r(k, j, 1, 3, p[11]);
                        r(k, j, 1, 1, p[12]);
                        if (b === 6) r(k, j + 1, 1, 2, p[13]);
                    }
                }
            if (above && [0, 3].includes(i)) {
                for (let j = 0; j < 16; j++) {
                    r(j, 0, 1, 1 + ((j * 13) % 3), i === 3 ? "#def9ff" : "#619f51");
                    if (j % 6 === 1) r(j, 0, 1, 4, i === 3 ? A : "#356a44");
                }
            }
            if (i === 2 || i === 5) {
                for (let y of [0, 8]) r(0, y, 16, 1, i === 2 ? "#fd9758" : "#ecb5ee");
            }
        } else {
            tile(id, tick);
            if (id === 2) {
                r(1, 1, 14, 1, p[4]);
                if (i === 5 || i === 2) r(6, 7, 4, 2, p[4]);
            }
            if (id === 4 && i === 3) for (let j = 0; j < 4; j++) r(j * 4 + 1, 1, 2, 1, I);
        }
    }
    function pxscale(s, x, y, fn) {
        c.save();
        c.translate(x, y);
        c.scale(s, s);
        fn();
        c.restore();
    }
    function disk(x, y, d, col) {
        for (let j = -d; j <= d; j++) {
            let w = Math.floor(Math.sqrt(d * d - j * j));
            r(x - w, y + j, w * 2 + 1, 1, col);
        }
    }
    function pine(x, y, h, q) {
        r(x - 1, y - h, 3, h, q);
        for (let j = 0; j < 3; j++) {
            let b = Math.floor(h * 0.5);
            for (let k = 0; k < b; k++) {
                let w = Math.floor(k * 0.51);
                r(x - w, y - h + j * Math.floor(h / 5) + k, 2 * w + 1, 1, q);
            }
        }
    }
    function land(i) {
        let p = palette[i],
            f = tick;
        pxscale(3, 0, 0, () => {
            for (let j = 0; j < 14; j++) {
                let mix = j / 13;
                let a = "#";
                for (let n of [1, 3, 5])
                    a += Math.round(
                        parseInt(p[5].slice(n, n + 2), 16) * (1 - mix) +
                            parseInt(p[6].slice(n, n + 2), 16) * mix
                    )
                        .toString(16)
                        .padStart(2, "0");
                r(0, 10 * j, 320, 11, a);
            }
            disk(230, 57, i === 5 ? 34 : 26, p[7]);
            if (i === 5) {
                disk(222, 51, 32, "#6569bf");
                for (let j = -2; j <= 2; j++) l(179, 82 + j, 280, 31 + j, j === 0 ? I : "#b88ded");
            }
            for (let j = 0; j < 54; j++) {
                let x = (j * 119) % 320,
                    y = (j * 17) % 90;
                if (i === 5 || i === 3) {
                    r(x, y, 1, 1, I);
                    if (j % 15 === 0) star(x, y, p[7]);
                } else if (j % 3 === 0) {
                    r(x, y, (j % 27) + 9, 2, p[6]);
                    r(x + 6, y - 2, j % 12, 2, p[6]);
                }
            }
            for (let d = 0; d < 3; d++) {
                let q = p[8 + d],
                    base = 104 + d * 15;
                for (let x = 0; x < 320; x++) {
                    let a = Math.sin(x * 0.042 + d * 3) * 9 + Math.cos(x * 0.076 + d) * 5;
                    let h = Math.floor(base + a + (i === 1 ? 0 : Math.sin(x * 1.8) * 1.5));
                    r(x, h, 1, 160 - h, q);
                    if (i === 3 || i === 4) {
                        let h2 = base - 36 + Math.floor(Math.abs(((x + 40 * d) % 97) - 49) * 0.84);
                        r(x, h2, 1, 160 - h2, q);
                        if (h2 < base - 25 + Math.floor(Math.cos(x * 0.7) * 4))
                            r(x, h2, 1, base - 21 - h2, i === 3 ? p[7] : O);
                    }
                }
                for (let j = 0; j < 23; j++) {
                    let x = (j * 73 + d * 15) % 329,
                        h = 12 + ((j * 29 + d * 9) % 37);
                    if (i === 0) pine(x, base + 9, h, q);
                    if (i === 1 && j % 4 === 0) {
                        r(x, base - h, 13, h + 9, q);
                        r(x - 4, base - h + 4, 22, 6, q);
                        r(x - 6, base - h + 10, 25, h, q);
                    }
                    if (i === 2 || i === 5) {
                        r(x, base - h, 17, h + 20, q);
                        r(x + 4, base - h - 6, 9, 8, q);
                        r(x + 7, base - h - 19, 2, 18, q);
                        if (i === 2) r(x + 5, base - h - 18, 6, 20, q);
                        r(x + 7, base - h - 19, 2, 2, R);
                        for (let k = 3; k < 14; k += 4) r(x + k, base - h + 4, 2, 2, j % 3 ? p[9] : p[7]);
                    }
                }
            }
            if (i === 0 || i === 1 || i === 3) {
                for (let x of [46, 274]) {
                    for (let k of [0, 16]) r(x + k, 84, 3, 55, K);
                    l(x, 92, x + 17, 131, K, 2);
                    l(x + 17, 92, x, 131, K, 2);
                    r(x - 3, 73, 25, 16, K);
                    r(x - 5, 69, 29, 5, K);
                    r(x, 77, 18, 4, p[7]);
                    r(x + 8, 48, 2, 22, K);
                    r(x + 10, 48, 15, 7, p[4]);
                }
            }
            if (i === 4)
                for (let j = 0; j < 55; j++)
                    r((j * 47) % 320, 125 - ((j * 37 + f) % 60), 1, 2, j % 3 ? O : Y);
            if (i === 5) {
                for (let x of [0, 292]) {
                    r(x, 0, 28, 160, K);
                    r(x + 8, 0, 3, 120, P);
                    for (let j = 0; j < 8; j++) r(x - 6, j * 18, 40, 6, D);
                }
            }
            r(0, 141, 320, 39, K);
            r(0, 141, 320, 3, p[4]);
            r(0, 146, 320, 4, S);
            for (let x = 0; x < 320; x += 16) l(x, 147, x + 5, 142, K, 3);
        });
    }
    function hero(x, y, s, i = 0, flip = false) {
        let q = [G, A, O, P, R, Y][i],
            m = ["#66ad2e", "#168cc2", "#d8532a", "#7b4cc6", "#b03441", "#e58824"][i];
        pxscale(s, x, y, () => {
            if (flip) {
                c.translate(88, 0);
                c.scale(-1, 1);
            }
            r(3, 44, 75, 3, K);
            r(6, 31, 66, 14, K);
            r(3, 33, 72, 9, K);
            r(7, 33, 63, 10, S);
            for (let j = 0; j < 6; j++) {
                let x = 13 + 10 * j;
                disk(x, 38, 5, K);
                disk(x, 38, 3, B);
                r(x - 1, 37, 3, 3, D);
            }
            for (let j = 0; j < 15; j++) r(8 + j * 4, 43, 3, 1, B);
            r(0, 24, 76, 10, K);
            r(6, 19, 62, 10, K);
            r(3, 25, 70, 6, m);
            r(8, 21, 58, 5, q);
            r(5, 24, 65, 3, q);
            r(6, 24, 63, 1, I);
            r(49, 27, 21, 4, q);
            r(63, 27, 6, 3, I);
            for (let j = 0; j < 4; j++) r(7 + 4 * j, 26, 2, 4, K);
            r(14, 10, 40, 12, K);
            r(18, 5, 32, 13, K);
            r(23, 2, 14, 4, K);
            r(16, 11, 35, 9, m);
            r(20, 7, 28, 10, q);
            r(20, 7, 28, 1, I);
            r(16, 0, 1, 11, K);
            r(15, 0, 3, 2, R);
            r(46, 10, 38, 8, K);
            r(49, 12, 33, 4, m);
            r(48, 12, 32, 2, I);
            box(77, 8, 11, 12, q, I, m);
            r(84, 11, 2, 6, K);
            r(35, 10, 4, 6, K);
            r(31, 12, 12, 2, K);
            r(36, 11, 2, 4, I);
            if (i === 1) {
                r(6, 13, 12, 3, A);
                r(2, 17, 11, 2, A);
            }
            if (i === 2) box(69, 24, 8, 21, O, I, m);
            if (i === 3) {
                r(22, 0, 3, 7, P);
                r(39, 0, 3, 7, P);
                l(24, 1, 32, 4, A);
                l(32, 4, 39, 1, A);
            }
        });
    }

    const hits = [];
    function start(stage, frame = 0) {
        level = stage;
        tick = frame;
        hits.length = 0;
        c.clearRect(0, 0, 960, 540);
    }
    function press(x, y) {
        for (let i = hits.length - 1; i >= 0; i--) {
            let b = hits[i];
            if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) {
                b.fn();
                return true;
            }
        }
        return false;
    }
    function area(x, y, w, h, fn) {
        if (fn) hits.push({ x, y, w, h, fn });
    }
    function pane(x, y, w, h, q = S, fill = D) {
        r(x + 3, y + 4, w, h, K);
        frame(x, y, w, h, q, fill);
        r(x + 5, y + 4, w - 10, 2, "#ffffff18");
    }
    function mid(s, x, y, size = 20, col = I, max = 940) {
        c.fillStyle = col;
        c.font = "bold " + size + 'px "Microsoft YaHei",sans-serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(String(s), x, y, max);
    }
    function wrap(s, x, y, width, size = 16, col = I) {
        let row = "",
            dy = size + 5;
        mid("", x, y, size, col);
        for (let ch of String(s || "")) {
            if (ch === "\n" || c.measureText(row + ch).width > width) {
                mid(row, x, y, size, col, width);
                row = "";
                y += dy;
            }
            if (ch !== "\n") row += ch;
        }
        mid(row, x, y, size, col, width);
    }
    function btn(x, y, w, h, s, fn, q) {
        pane(x, y, w, h, q || B, q || D);
        mid(s, x + w / 2, y + h / 2, Math.min(21, Math.floor(h * 0.45)), q ? K : I, w - 9);
        area(x, y, w, h, fn);
    }
    function dim(a = 0.75) {
        r(0, 0, 960, 540, "rgba(4,10,24," + a + ")");
    }
    return {
        K,
        D,
        S,
        B,
        I,
        G,
        Y,
        R,
        A,
        P,
        O,
        W,
        H,
        J,
        r,
        l,
        text,
        mid,
        wrap,
        pane,
        btn,
        dim,
        area,
        press,
        start,
        land,
        hero,
        sprite,
        tank,
        gun,
        drop,
        themed,
        ground,
        tile,
        flame,
        disk,
        ring,
        names,
        accent,
        c
    };
}
