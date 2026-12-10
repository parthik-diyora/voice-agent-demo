company: Monarch NICE 1000+ G+7 Wiring Drawing (UPS)
Verified transcription of "NICE 1000+ WIRING DRAWING.pdf" (HEER Control & Technology, Ahmedabad): G+7 -- AUTO DOOR -- 1 REED (ENCODER) -- DOWN COLLECTIVE -- MONARCH NICE 1000+ drive, UPS base (inbuilt UPS system).
File name must match the PDF name. Each `<!-- page: N -->` block replaces the jumbled pdf.js text of that PDF page.
Category comes from the upload folder (uploads/Monarch/), so this drawing is answered together with the NICE1000+ quick start-up guide.
Convention: "terminal = WIRE LABEL". Terminals with the same wire label are connected. "-" = unused / not labelled.

<!-- page: 1 -->
# Page 1 — Terminal blocks TB1 to TB6 (Monarch NICE 1000+, G+7 auto door, 1 reed with encoder, down collective, UPS base)
Lift serves ground + 7 floors, down collective. Positioning by encoder with one level reed (door zone). The panel has an inbuilt UPS (battery rescue).

### TB1 — Terminal block 1: main supply, UPS supply, motor, brake, fan, extra 230V, braking resistor
- TB1-1 = R
- TB1-2 = Y
- TB1-3 = B: 3 phase supply (main), to MCB1.
- TB1-4 = P, TB1-5 = N: UPS supply, 220V AC (to MCB2).
- motor, 3 phase, motor body earthed:
  - TB1-6 = U
  - TB1-7 = V
  - TB1-8 = W
- TB1-9 = BR+, TB1-10 = BR-: brake, 110V DC (from bridge card terminals 3 BR+ and 4 BR-).
- TB1-11 = FN, TB1-12 = N2: auto fan, 230V AC (FN is switched by the FAN relay, P1 -> FN).
- TB1-13 = P1, TB1-14 = N2: extra 230V AC.
- TB1-15 = DBR2, TB1-16 = DBR2: DBR, dynamic braking resistor. The drawing prints DBR2 on both terminals; the drive side is (+) = DBR1 and PB = DBR2, so one of them is DBR1 (check on site).

### TB2 — Terminal block 2: 110V AC safety chain and door locks
- TB2-1 = 110, TB2-2 = FINAL: FINAL, 110V AC (safety chain: 110 out, FINAL back).
- TB2-3 = FINAL1, TB2-4 = CIL: cabin lock (car door lock), 110V AC.
- TB2-5 = CIL, TB2-6 = LIL: landing lock (landing door locks), 110V AC.
- Path: 110 -> safety switches -> FINAL -> single phase preventer contact (C = FINAL, NO = FINAL1) -> FINAL1 -> cabin lock -> CIL -> landing locks -> LIL.
- Drive detection inputs (110V AC, CN7): X25 = FINAL3 (safety circuit), X26 = CIL (door lock circuit 1), X27 = LIL (door lock circuit 2), XCM = N(X) (common).

### TB3 — Terminal block 3: cabin call and door buttons (all N.O.)
- TB3-1 = 0V (button common).
- TB3-2 = DOP (N.O.): door open button -> drive L1.
- TB3-3 = DCP (N.O.): door close button -> drive L2.
- TB3-4 = C0 (N.O.): car call ground floor -> drive L5.
- TB3-5 = C1 (N.O.): car call floor 1 -> drive L6.
- TB3-6 = C11 (N.O.) -> drive L7. The drawing shows only C0, C1 and C11; further car calls follow on the next L terminals.

### TB4 — Terminal block 4: landing calls (all N.O.)
- TB4-1 = 0V (button common).
- TB4-2 = L0 (N.O.): landing call ground floor -> drive L13.
- TB4-3 = L1 (N.O.): landing call floor 1 -> drive L14.
- TB4-4 = L11 (N.O.) -> drive L15. The drawing shows only L0, L1 and L11.

### TB5 — Terminal block 5: 24V DC shaft, inspection, function and door inputs, door drive
- TB5-1 = 24V, TB5-2 = 24V.
- TB5-3 = DZ (N.O.): level sensor (door zone reed) -> drive input X1.
- TB5-4 = UFC (N.C.): up final cut -> drive input X9.
- TB5-5 = DFC (N.C.): down final cut -> drive input X10.
- TB5-6 = USL (N.C.): top slow limit -> drive input X11.
- TB5-7 = DSL (N.C.): bottom slow limit -> drive input X12.
- TB5-8 = INS1 (N.C.): inspection control common. Through the INS/NOR switch it becomes INS -> drive input X4.
- TB5-9 = I-UP (N.O.): inspection UP -> drive input X5.
- TB5-10 = I-DN (N.O.): inspection DOWN -> drive input X6.
- TB5-11 = FIRE (N.O.): fire switch -> drive input X7.
- TB5-12 = ATTN (N.O.): attendant -> drive input X16.
- TB5-13 = STOP (N.O.): stop -> drive input X8.
- TB5-14 = OL (N.O.): overload -> drive input X13.
- TB5-15 = DOL (N.O.): door open limit (door drive limit) -> drive input X14.
- TB5-16 = DCL (N.O.): door close limit -> drive input X18.
- TB5-17 = SENS (N.O.): door sensor (light curtain) -> drive input X17.
- TB5-18 = DOL1: door 1 open limit (second door) -> drive input X20.
- TB5-19 = DCL1: door 1 close limit (second door) -> drive input X21.
- TB5-20 = SENS1 (N.O.): door 1 sensor (second door) -> drive input X19.
- TB5-21 = DRCOM, TB5-22 = DOPEN, TB5-23 = DCLOSE: door drive (door operator) commands: DRCOM = drive YM1, DOPEN = drive Y6, DCLOSE = drive Y7.
- TB5-24 = DRCOM1, TB5-25 = DOPEN1, TB5-26 = DCLOSE1: second door drive: DOPEN1 = drive Y8, DCLOSE1 = drive Y9. The drive shows one common, YM1, for Y6 to Y9.

### TB6 — Terminal block 6: 7 segment display, OSG remote, battery
- TB6-1 = 24V (display supply).
- 7 segment display (each output switches to 0V, common YM2 = 0V):
  - TB6-2 = A -> drive Y10
  - TB6-3 = B -> drive Y11
  - TB6-4 = C -> drive Y12
  - TB6-5 = D -> drive Y13
  - TB6-6 = E -> drive Y14
  - TB6-7 = F -> drive Y15
  - TB6-8 = G -> drive Y16
  - TB6-9 = H (not wired to the drive on the drawing)
  - TB6-10 = UA: up arrow (drive Y17 = UA1, through brake contactor pole L3 UA1 -> T3 UA).
  - TB6-11 = DA: down arrow (drive Y18 = DA1, through brake contactor aux NO DA1 -> DA).
- TB6-12 = STOP, TB6-13 = RUN: OSG (over speed governor remote stop / run, from inspection box switch V1).
- TB6-14 = STOP1, TB6-15 = RUN1: OSG1 (second governor, from inspection box switch V2).
- TB6-16 = +U, TB6-17 = -W: battery connection (UPS battery bank, +U through the 32 A MCB / fuse to +U1).

<!-- page: 2 -->
# Page 2 — SPP, SMPS, 6000VA transformer, MCBs, fuses, line choke (Monarch NICE 1000+ UPS base)

### Single phase preventer (SPP)
- SPP R = R1, SPP Y = Y1, SPP B = B1 (supply after MCB1).
- First contact set: C = FINAL, NO = FINAL1, NC = -. With all three phases healthy it closes FINAL -> FINAL1 in the safety chain.
- Second contact set (NC, C, NO): not used.

### S.M.P.S. (24V DC power supply)
- SMPS-1 L = 130 (130V AC from the transformer).
- SMPS-2 N = N(X).
- SMPS-3 E = E (earth).
- SMPS-4 24V = 24V, SMPS-5 0V = 0V.

### 6000VA transformer
- Primary (input) taps: 0V = R4, 215V = -, 230V = S, 380V = -, 415V = Y4, 440V = -.
- Normal mode: R4 = R1 and Y4 = Y1 (through UPS contactor NC contacts), so 415V is across R1-Y1.
- UPS mode: R4 = N and S = P (through UPS contactor NO contacts), so the 230V tap is fed from the UPS output.
- Secondary (output): 0V = N(X), 110V = 110, 120V = 120, 130V = 130, 230V = P(X).
- 110 feeds the safety chain, 120 feeds the brake bridge, 130 feeds the SMPS, P(X) / N(X) give 230V AC.

### MCB1, MCB2, fuses
- MCB1 (3 pole): R / Y / B (from TB1) <-> R1 / Y1 / B1.
- MCB2 (2 pole): P / N (UPS supply from TB1) <-> P1 / N.
- Fuses (2): P(X) -> P1, N(X) -> N2 (230V AC to fan and extra 230V).
- Fuse (1): +U -> +U1 (battery positive to the UPS card).

### Line choke (input reactor)
- R1 in -> R2 out, Y1 in -> Y2 out, B1 in -> B2 out. R2 / Y2 / B2 go to the MAIN contactor poles.

<!-- page: 3 -->
# Page 3 — Contactors: MAIN, UPS, MOTOR, BRAKE (Monarch NICE 1000+ UPS base)

### MAIN contactor, 110V AC coil
- Poles (NO): L1 = R3 / T1 = R2, L2 = Y3 / T2 = Y2, L3 = B3 / T3 = B2. Line choke R2 Y2 B2 -> R3 Y3 B3 -> drive R S T.
- Aux NO: FINAL3 / FINAL 1.
- Aux NC: N1 / N.
- Coil: A1 = FINAL2, A2 = N(X). FINAL2 comes from the UPS contactor NC aux, so MAIN is on only when UPS is off.
- Second aux block: NC FINAL3 / FINAL 1, NC - / -.
- FINAL3 goes to drive X25 (safety circuit detection).

### UPS contactor, 230V AC coil
- Poles (NO): L1 = R3 / T1 = P, L2 = Y3 / T2 = N, L3 = FINAL1 / T3 = FINAL. In UPS mode the drive R S is fed with 230V AC from the UPS (P, N).
- Aux NO: MF / 24V (UPS mode feedback to drive X22).
- Aux NC: FINAL1 / FINAL2 (interlock: feeds the MAIN contactor coil).
- Coil: A1 = UPS (drive output M0, Y0 = P), A2 = N1.
- Aux block for the transformer tap change: NO R4 / N, NC R4 / R1, NC Y4 / Y1, NO S / P.

### MOTOR contactor (RUN), 110V AC coil
- Poles (NO): L1 = U1 / T1 = U, L2 = V1 / T2 = V, L3 = W1 / T3 = W. Drive U V W (U1 V1 W1) -> motor U V W.
- Aux NO: BR11 / 120 (120V AC to the brake contactor).
- Aux NC: 24V / RF: motor contactor feedback -> drive X2.
- Coil: A1 = RUN (drive M1, Y1 = LIL), A2 = N(X). The coil is fed from LIL, so it runs only with the door locks closed.
- Motor shorting contacts (NC): U / W and V / W. With the contactor off the motor windings are shorted.

### BRAKE contactor, 110V AC coil
- Poles (NO): L1 = BR11 / T1 = BRK1, L2 = N(X) / T2 = BRK2, L3 = UA1 / T3 = UA. BRK1 / BRK2 feed the brake bridge card (AC input).
- Aux NO: DA1 / DA (down arrow display).
- Aux NC: 24V / BF: brake contactor feedback -> drive X3.
- Coil: A1 = BR (drive M2, Y2 = LIL), A2 = N(X).

<!-- page: 4 -->
# Page 4 — Monarch NICE 1000+ drive terminal connections (G+7 auto door, down collective; page title says ARD base)

### NICE 1000+ inputs CN1 / CN6 (24V DC, X1 to X24)
- 24V = 24V, COM = 0V.
- X1 = DZ (door zone / level reed)
- X2 = RF (RUN / motor contactor feedback)
- X3 = BF (brake contactor feedback)
- X4 = INS (inspection)
- X5 = I-UP (inspection up)
- X6 = I-DN (inspection down)
- X7 = FIRE
- X8 = STOP
- X9 = UFC (up final cut)
- X10 = DFC (down final cut)
- X11 = USL (top slow limit)
- X12 = DSL (bottom slow limit)
- X13 = OL (overload)
- X14 = DOL (door open limit)
- X15 = -
- X16 = ATTN (attendant)
- X17 = SENS (door sensor)
- X18 = DCL (door close limit)
- X19 = SENS1 (door 1 sensor)
- X20 = DOL1 (door 1 open limit)
- X21 = DCL1 (door 1 close limit)
- X22 = MF (UPS mode feedback, from UPS contactor aux NO)
- X23 = MOR (rescue operation input, from the MRO switch in the inspection box)
- X24 = -
- AI-M = -, AI = - (analog load cell not used).

### NICE 1000+ button terminals CN4 / CN2 (L1 to L26)
- 24V = 24V, COM = 0V.
- L1 = DOP (door open button)
- L2 = DCP (door close button)
- L3 = -, L4 = -
- L5 = C0 (car call ground)
- L6 = C1 (car call floor 1)
- L7 = C11
- L8 to L12 = -
- L13 = L0 (landing call ground)
- L14 = L1 (landing call floor 1)
- L15 = L11
- L16 to L26 = -

### NICE 1000+ relay outputs CN7 (Y0 to Y3) and 110V detection (X25 to X27)
- Y0 = P, M0 = UPS: switches the UPS contactor coil.
- Y1 = LIL, M1 = RUN: switches the MOTOR (RUN) contactor coil from LIL.
- Y2 = LIL, M2 = BR: switches the BRAKE contactor coil from LIL.
- Y3 = -, M3 = -.
- XCM = N(X) (common of the 110V detection inputs).
- X25 = FINAL3 (safety circuit), X26 = CIL (cabin lock / door lock circuit 1), X27 = LIL (landing lock / door lock circuit 2).
- second XCM = -.

### NICE 1000+ relay outputs CN8 / CN9 (Y6 to Y22)
- Y6 = DOPEN (door open), Y7 = DCLOSE (door close), Y8 = DOPEN1, Y9 = DCLOSE1; YM1 = DRCOM (common for Y6 to Y9).
- 7 segment display: Y10 = A, Y11 = B, Y12 = C, Y13 = D, Y14 = E, Y15 = F, Y16 = G; YM2 = 0V (common for Y10 to Y16).
- Y17 = UA1 (up arrow), Y18 = DA1 (down arrow).
- Y19 = MOR-1 (drives the coil of the second 24V DC relay, page 5).
- Y20 = -.
- Y21 = FAN (drives the FAN relay coil, page 5).
- Y22 = -.
- YM3 = 0V (common for Y17 to Y22).

### NICE 1000+ power terminals
- E = E (earth)
- R = R3, S = Y3, T = B3 (from MAIN contactor, or from UPS contactor in UPS mode)
- (-) = -
- (+) = DBR1, PB = DBR2: braking resistor.
- U = U1, V = V1, W = W1 (to MOTOR contactor).

<!-- page: 5 -->
# Page 5 — Fan relay, MOR relay, brake bridge card, inspection control box (Monarch NICE 1000+ UPS base)

### FAN relay (2 C/O, 24V DC coil)
- Contact 1: NC = -, C = P1, NO = FN. Closing gives 230V AC to the auto fan (TB1-11 FN).
- Contact 2: not used.
- Coil: + = 24V, - = FAN (drive Y21, common YM3 = 0V).

### Second relay (2 C/O, 24V DC coil; printed FAN RELAY, driven by MOR-1)
- Contact 1: NC = -, C = 120, NO = BR11. Gives 120V AC to BR11 (brake supply) in rescue operation, in parallel with the MOTOR contactor aux NO BR11 / 120.
- Contact 2: not used.
- Coil: + = 24V, - = MOR-1 (drive Y19).

### Bridge card (BC), brake rectifier
- BC-1 = BRK1, BC-2 = BRK2: AC input (from BRAKE contactor T1 / T2).
- BC-3 (+) = BR+, BC-4 (-) = BR-: DC output to the brake (TB1-9 / TB1-10, 110V DC).
- BC-5 (+), BC-6 (-), BC-7, BC-8: not used.

### Inspection control box
- INS1 -> INS: N.C., INS/NOR switch (opens in inspection: drive X4).
- INS1 -> I-UP: N.O., INS-UP push button (drive X5).
- INS1 -> I-DN: N.O., INS-DOWN push button (drive X6).
- MRO -> 24V: N.O. switch (rescue operation; MOR input X23).
- V1 -> 24V: N.O.
- V1 -> RUN: N.O. (OSG remote, TB6-13).
- V1 -> STOP: N.O. (OSG remote, TB6-12).
- V2 -> 24V: N.O.
- V2 -> RUN1: N.O. (OSG1 remote, TB6-15).
- V2 -> STOP1: N.O. (OSG1 remote, TB6-14).

<!-- page: 6 -->
# Page 6 — Inbuilt UPS system: UPS card, 5 HP UPS transformer, battery (Monarch NICE 1000+ UPS base)

### UPS input and charger supply
- Input: 1P+N 230V AC power from main power: P, N.
- 12V AC transformer (X'MAR 12VAC): primary 1 = P, 2 = N; secondary 3 = TR2 (12V AC), 4 = TR1 (0V AC).
- UPS card TR1 / TR2 = 12V AC from that transformer. Card R = 0V AC side (TR1), card Y = 12V AC side (TR2).
- 110 OUT switch: two-pole switch between P1 / N and P / N.

### UPS output
- Output to main control panel: P1, N (feeds the panel UPS supply TB1-4 P / TB1-5 N).
- UPS transformer (UPS X'MER, 5 HP): terminals N and P1 on the output side, with a 6 MFD capacitor across N and P1.
- UPS transformer FB / FB = UPS card FB / FB (feedback).
- UPS transformer XR1 / XR2 = UPS card XR1 / XR2 (fixed wire in the transformer).

### Battery
- 4 batteries of 12V DC / 12 Ah in series (48V DC).
- Battery + = +U -> 32 A MCB -> +U1 (UPS card +U1).
- Battery - = -W -> UPS card -W.
- Battery terminals in the panel: TB6-16 = +U, TB6-17 = -W.
