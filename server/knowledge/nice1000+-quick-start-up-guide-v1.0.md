Verified transcription of the picture-only pages of "nice1000+-quick-start-up-guide-v1.0.pdf" (INOVA Automation, NICE Series Integrated Elevator Solution, NICE1000+ Quick Start-Up Guide V1.0, Monarch).
File name must match the PDF name. Each `<!-- page: N -->` block replaces the pdf.js text of that PDF page (PDF page number, which is one more than the printed page number from page 19 on). Pages without a marker keep their own text.
Only pages whose content is a picture (wiring diagram, pin table, installation figure) are transcribed here; each block includes the page's printed text too, because the block replaces it.
No `company:` / `manual:` line: this is the main manual of the Monarch category (upload folder uploads/Monarch/).

<!-- page: 4 -->
# Page 4 — 2.2 System configuration of NICE1000+ (basic connection diagram)
The NICE1000+ Integrated Elevator Control Solution combines the functions of both elevator control and a high performance vector AC drive.

### Basic connection diagram: standard 8 floors full collective, expansion 16 floors full collective
- Landing operation panel (LOP): standard floors are wired to the NICE1000+ directly; expansion floors (up to 16 floors full collective) need the expansion I/O card MCTC-KZ-D.
- LOP / COP flat cables shown: 22 x 0.75 mm² flat cable from the controller to the first LOP, then 20, 15 and 13 x 0.75 mm² flat cables between LOPs; 2 x (12 x 0.75 mm²) flat cables from the controller to the car (COP).
- COP: car operating panel in the car (car call buttons, door buttons, floor display).
- Hot pluggable keypad: remote keypad MCTC-MDKE.

### Motor type and encoder feedback (PG card per encoder)
- PM (gearless) motor:
  - MCTC-PG-E: Weton SinCos E158C9.25 / ERN1387 encoder with C, D signals.
  - MCTC-PG-F1: SinCos ECN1313 / ECN413 encoder with EnDat 2.0 / 2.1.
  - MCTC-PG-D: quadrature incremental encoder (A+, A-, B+, B-) with UVW commutation signals.
- Induction (geared) motor:
  - MCTC-PG-A2: incremental encoders (A, B signals).
  - MCTC-PG-E: quadrature incremental encoders (A+, A-, B+, B- signals, 5V HTL).

<!-- page: 15 -->
# Page 15 — 2.9.2 PG card selection (absolute encoder), PG card wiring, 2.9.3 ECN1313 encoder wiring

### Absolute encoder PG card
- Absolute encoder (ECN413 / ECN1313): PG card MCTC-PG-F1 (encoder connector CN1, J1 plugs into controller J12).

### PG card connection to the controller
- Three-phase AC power supply -> safety contactor -> NICE1000new R, S, T; earth to the earth terminal.
- Braking resistor between (+) and PB. (-) not used.
- U, V, W -> motor; motor and controller earthed.
- Encoder on the motor -> PG card CN1 (MCTC-PG-E shown), PG card J1 -> controller J12.

### 2.9.3 HEIDENHAIN ECN1313 (Sin/Cos) encoder 14-pin description
- 1a = DATA- (Pink)
- 2a = A+ (Green/Black)
- 3a = 0V Sensor (White)
- 4a = B+ (Blue/Black)
- 5a = CLOCK- (Yellow)
- 6a = 5V Sensor (Blue)
- 1b = 5V Up (Brown/Green)
- 2b = CLOCK+ (Violet)
- 3b = B- (Red/Black)
- 4b = 0V UN (White/Green)
- 5b = A- (Yellow/Black)
- 6b = DATA+ (Gray)
- Signals A and B: sine waves 0.8 to 1.2 Vss (about 1 Vss), B is 90° electrical behind A.

### ECN413 / ECN1313 to MCTC-PG-F1 (SinCos encoder card), female 15-way D-type encoder connector
- DB15 pin 1 = B- = encoder 3b (Red/Black)
- DB15 pin 3 = 0V sen = encoder 3a (White)
- DB15 pin 5 = A+ = encoder 2a (Green/Black)
- DB15 pin 6 = A- = encoder 5b (Yellow/Black)
- DB15 pin 7 = 0V = encoder 4b (White/Green, 0V UN)
- DB15 pin 8 = B+ = encoder 4a (Blue/Black)
- DB15 pin 9 = 5V = encoder 1b (Brown/Green, 5V Up)
- DB15 pin 10 = CLK+ = encoder 2b (Violet)
- DB15 pin 11 = CLK- = encoder 5a (Yellow)
- DB15 pin 12 = Data+ = encoder 6b (Gray)
- DB15 pin 13 = Data- = encoder 1a (Pink)
- DB15 pin 15 = Vp sen = encoder 6a (5V sensor; the wiring figure prints its colour as Black, the pin table as Blue)
- DB15 pins 2, 4 and 14: not used. Cable shield to PE.

<!-- page: 16 -->
# Page 16 — 2.1.1 Encoder connection for ERN1387, 2.1.2 quadrature incremental encoder with commutation 8192 PPR

### HEIDENHAIN ERN1387 (Sin/Cos) encoder 14-pin description
- 1a = C- (Pink)
- 2a = A- (Yellow/Black)
- 3a = 0V Thermistor (White)
- 4a = R- (Black)
- 5a = B- (Red/Black)
- 6a = D- (Violet)
- 7a = Up Thermistor (Blue)
- 1b = VCC (Brown/Green)
- 2b = D+ (Yellow)
- 3b = B+ (Blue/Black)
- 4b = R+ (Red)
- 5b = 0V (White/Green)
- 6b = A+ (Green/Black)
- 7b = C+ (Gray)

### 2.1.1 ERN1387 to MCTC-PG-E, female 15-way D-type encoder connector
- DB15 pin 1 = B- = encoder 5a (Red/Black)
- DB15 pin 3 = Z+ = encoder 4b (Red, R+)
- DB15 pin 4 = Z- = encoder 4a (Black, R-)
- DB15 pin 5 = A+ = encoder 6b (Green/Black)
- DB15 pin 6 = A- = encoder 2a (Yellow/Black)
- DB15 pin 7 = COM = encoder 5b (White/Green, 0V)
- DB15 pin 8 = B+ = encoder 3b (Blue/Black)
- DB15 pin 9 = VCC = encoder 1b (Brown/Green)
- DB15 pin 10 = C+ = encoder 7b (Gray)
- DB15 pin 11 = C- = encoder 1a (Pink)
- DB15 pin 12 = D+ = encoder 2b (Yellow)
- DB15 pin 13 = D- = encoder 6a (Violet)
- Thermistor wires 3a / 7a are not connected to the PG card. Cable shield to PE.

### 2.1.2 Quadrature incremental encoder with commutation, 8192 PPR, to MCTC-PG-D (female 15-way D-type)
- DB15 pin 1 = A+ (printed "A-" in the guide, the same as pin 2; by the pin pattern it is A+)
- DB15 pin 2 = A-
- DB15 pin 3 = B+
- DB15 pin 4 = B-
- DB15 pin 5 = NC
- DB15 pin 6 = NC
- DB15 pin 7 = U+
- DB15 pin 8 = U-
- DB15 pin 9 = V+
- DB15 pin 10 = V-
- DB15 pin 11 = W+
- DB15 pin 12 = W-
- DB15 pin 13 = VCC
- DB15 pin 14 = COM
- DB15 pin 15 = NC
- Cable shield to PE.

<!-- page: 17 -->
# Page 17 — 3. Elevator hoistway switches and sensor installation, 3.1 Terminal floor switches mounting position

### Switch positions in the hoistway (top to bottom)
- Up final limit switch: 150 mm above the up limit switch.
- Up limit switch: 30 to 50 mm above the top leveling position.
- Up slow-down switch: distance L below the top leveling position, L > V² / (2 x F3-08).
- Leveling plate (floor N): length D, 80 mm <= D <= 200 mm.
- Down slow-down switch: distance L above the bottom leveling position, L > V² / (2 x F3-08).
- Down limit switch: 30 to 50 mm below the bottom leveling position.
- Down final limit switch: 150 mm below the down limit switch.
- In the formula, "L" is the slow-down distance, "V" is F0-04 (rated elevator speed) and "F3-08" is the special deceleration rate. The default value of F3-08 is 0.5 m/s².

### Slow-down switch distance by rated speed (F3-08 = 0.5 m/s²)
- Rated speed 0.4 m/s: slow-down switch distance 0.5 to 0.6 m.
- Rated speed 0.5 m/s: 0.6 to 0.8 m.
- Rated speed 0.63 m/s: 0.8 to 1.0 m.
- Rated speed 0.75 m/s: 0.9 to 1.2 m.
- Rated speed 1.0 m/s: 1.2 to 1.6 m.
- Rated speed 1.5 m/s and 1.75 m/s: 1.8 to 2.5 m.

<!-- page: 18 -->
# Page 18 — 3.2 Installation of levelling plate / flag and switches
The leveling switch on the car detects the leveling plate in the hoistway (door zone signal detection).
NICE1000+ supports three combinations of door zone and up / down levelling sensors / switches for stopping at floor level.

### 1 leveling switch: door zone only
- Door zone signal from +24 VDC to X1.
- NO contact: F5-01 = 03 (NO).
- NC contact: F5-01 = 103 (normally closed, NC).

### 2 leveling switches: up leveling and down leveling
- Up leveling signal to X22, down leveling signal to X24 (X22 and X24 are recommended), from +24 VDC.
- NC contacts: F5-22 = 101 (NC), F5-24 = 102 (NC).
- NO contacts: F5-22 = 01 (NO), F5-24 = 02 (NO).

### 3 leveling switches: up leveling, door zone and down leveling
- Up leveling to X22, door zone to X23, down leveling to X24 (X22, X23 and X24 are recommended), from +24 VDC.
- NC contacts: F5-22 = 101 (NC), F5-23 = 103 (NC), F5-24 = 102 (NC).
- NO contacts: F5-22 = 01 (NO), F5-23 = 03 (NO), F5-24 = 02 (NO).
- This third method (up / down levelling switches plus door zone) is used mainly for re-levelling and advance floor levelling; these functions need three or four switches along with the MCTC-SCB-A board.

<!-- page: 19 -->
# Page 19 — 4. Complete electrical configuration of NICE1000+ with all field interfaces (default settings, printed page 20)
Notes on the figure: 1. Functions of the I/O terminals are set in parameter groups F5, F6 and F7. 2. The figure is only a wiring example; the wiring varies with the type of display board. 3. The extension board is used only when the I/O terminals on the MCB are not enough. 4. The parameter settings shown are the defaults; set them on site as required.

### Power circuit
- Three-phase AC power supply -> safety contactor -> R, S, T; earth terminal to earth.
- Braking resistor between (+) and PB; (-) not used.
- U, V, W -> RUN contactor -> motor; braking mechanism (brake) with contact K2.
- Encoder on the motor (shield earthed) -> PG card MCTC-PG (J12 interface on the controller).
- CN12 (RJ45): external operation panel / keypad. CN10: USB interface. CN3: GND, CAN-, CAN+, GND, MOD-, MOD+ (CAN for parallel control; MOD reserved). CN5: cable to MCTC-KZ-D extension card CN2.

### CN1 inputs X1 to X14 (24V DC, default functions)
- 24V = +24 VDC, COM = 0V.
- X1 = Door zone
- X2 = RUN contactor feedback
- X3 = Brake contactor feedback
- X4 = Inspection signal (from the inspection circuit)
- X5 = Inspection up
- X6 = Inspection down
- X7 = Fire emergency
- X8 = Elevator lock
- X9 = Up limit
- X10 = Down limit
- X11 = Up slow-down switch
- X12 = Down slow-down switch
- X13 = Overload
- X14 = Door open limit

### CN6 inputs X15 to X24, analog input (default functions)
- X15 = Light curtain
- X16 = Attendant state
- X17 = Direction change
- X18 = Door close limit
- X19 = Emergency evacuation feedback
- X20 = Shorting motor stator feedback
- X21 = Reserved
- X22 = Reserved
- X23 = Reserved
- X24 = Reserved
- AI-M / AI = Analog load cell signal.

### Inspection circuit (to X4, X5, X6)
- +24 VDC -> car top inspection switch (contacts 1-2 and 3-4) -> emergency electric operation switch -> X4.
- Up: car top Inspection common + Up buttons, and emergency electric operation Up button -> X5.
- Down: car top Inspection common + Down buttons, and emergency electric operation Down button -> X6.
- Contacts 5-6 of the car top inspection and emergency electric operation switches: short shaft safety switches.

### CN4 / CN2 buttons L1 to L26 (default functions, 24V / COM supply)
- L1 = Door 1 open button
- L2 = Door 1 close button
- L3 = Door 1 open delay button
- L4 = Reserved
- L5 = Floor 1 door 1 car call
- L6 = Floor 2 door 1 car call
- L7 = Floor 3 door 1 car call
- L8 = Floor 4 door 1 car call
- L9 = Floor 5 door 1 car call
- L10 = Reserved
- L11 = Reserved
- L12 = Reserved
- L13 = Floor 1 door 1 up call
- L14 = Floor 2 door 1 up call
- L15 = Floor 3 door 1 up call
- L16 = Floor 4 door 1 up call
- L17 = Floor 2 door 1 down call
- L18 = Floor 3 door 1 down call
- L19 = Floor 4 door 1 down call
- L20 = Floor 5 door 1 down call
- L21 to L26 = Reserved
- L1 to L9 are the button inputs of the in-car operation box; each L terminal is both the button input and the button lamp output.

### CN7 relay outputs Y0 to Y3 and 110V detection X25 to X27
- Y0 / M0: not used in the figure.
- Y1 = RUN contactor output, M1 = RUN contactor output COM: switches the RUN contactor coil (+110 VAC / -110 VAC).
- Y2 = Brake contactor output, M2 = Brake contactor output COM: switches the brake contactor coil (110 VAC).
- Y3 = Fan / lamp output, M3 = Fan / lamp output COM: lamp / fan running.
- XCM = Safety / door lock circuit COM
- X25 = Safety circuit
- X26 = Door lock circuit 1
- X27 = Door lock circuit 2

### CN8 relay outputs Y6 to Y14
- Y6 = Door 1 open output (door machine)
- Y7 = Door 1 close output (door machine)
- Y8 = Reserved
- Y9 = Reserved
- YM1 = common for Y6 to Y9 (power supply of door machine signal)
- Y10 = Low 7-segment a output
- Y11 = Low 7-segment b output
- Y12 = Low 7-segment c output
- Y13 = Low 7-segment d output
- Y14 = BCD code high-order bit output

### CN9 relay outputs Y15 to Y22
- Y15 = Reserved
- Y16 = Inspection output
- YM2 = common for Y10 to Y16, connected to +24 VDC
- Y17 = Up arrow display output
- Y18 = Down arrow display output
- Y19 = Minus sign display output
- Y20 = Returning to base floor at fire emergency
- Y21 = Buzzer output
- Y22 = Overload output
- YM3 = common for Y17 to Y22

### BCD code display boards (top floor to bottom floor, all in parallel)
- Each display board terminal: Segment a = Y10, Segment b = Y11, Segment c = Y12, Segment d = Y13, High-order bit = Y14, Inspection = Y16, Up arrow = Y17, Down arrow = Y18, Minus sign display = Y19.

### MCTC-KZ-D extension card (only when the MCB I/O is not enough)
- CN2: cable to the controller CN5.
- CN1 relay outputs: YM (common), Y27, Y26, Y25, Y24, Y23, Y5, Y4.
- CN3: L27 to L38, CN4: L39 to L50: button input and button indicator output.
