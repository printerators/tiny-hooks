import Cadova

/// A small hook to stick on a wall or a cabinet door with double-sided tape or glue: a flat base plate with a round
/// peg standing up near one end, leaning back 15° over the plate so things hung on it stay on.
///
/// The standard hook is a 5 mm peg, 10 long, on a 20 × 10 × 2 plate, with the peg's centre 5 from the plate's end. It
/// prints as it is, plate down, without supports: the peg leans only 15°.
public struct TinyHook: Geometry3D {
    public static let lean = 15°
    public static let chamfer = 0.4
    /// Room the plate keeps at least around the peg, so the peg's foot is always on the plate
    public static let minimumMargin = 1.0
    /// Room in front of the peg, between it and the plate's end, when the plate is long enough
    public static let endMargin = 2.5

    /// Diameter of the peg
    public var diameter: Double
    /// From where the peg's axis leaves the middle of the plate to the peg's tip, along the peg
    public var pegLength: Double
    public var plateLength: Double
    public var plateWidth: Double
    public var plateThickness: Double

    public init(diameter: Double, pegLength: Double = 10, plateLength: Double = 20, plateWidth: Double = 10, plateThickness: Double = 2) {
        self.diameter = diameter
        self.pegLength = pegLength
        self.plateLength = plateLength
        self.plateWidth = plateWidth
        self.plateThickness = plateThickness
    }

    /// The plate as it is made: never narrower or shorter than the peg plus the minimum margin on each side
    public var length: Double { max(plateLength, diameter + Self.minimumMargin * 2) }
    public var width: Double { max(plateWidth, diameter + Self.minimumMargin * 2) }
    /// From the plate's end to the peg's centre: the end margin past the peg, or the middle of a plate too short for it
    public var pegInset: Double { min(diameter / 2 + Self.endMargin, length / 2) }

    public var body: any Geometry3D {
        let radius = diameter / 2
        // The peg starts below the plate, so its foot is inside the plate however thick it is and however it leans,
        // and what reaches below the plate's underside is cut off, so it stays flat on the print bed
        let below = radius + 1

        Rectangle(x: length, y: width)
            .extruded(height: plateThickness, topEdge: .chamfer(depth: Self.chamfer))
            .adding {
                Circle(diameter: diameter)
                    .extruded(height: pegLength + below, topEdge: .chamfer(depth: Self.chamfer))
                    .translated(z: -below)
                    .rotated(y: -Self.lean)
                    .translated(x: length - pegInset, y: width / 2, z: plateThickness / 2)
            }
            .subtracting {
                Box(x: length * 3 + pegLength * 2, y: width * 3, z: diameter * 2)
                    .translated(x: -length - pegLength * 2, y: -width, z: -diameter * 2)
            }
    }
}
