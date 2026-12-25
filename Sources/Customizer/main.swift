import Cadova
import TinyHook

await Project(options: .format3D(.stl)) {
    Metadata(
        title: "Tiny hook",
        description: "A small hook to stick on a wall or a cabinet door, for keys, cables and small tools.",
        license: "MIT"
    )

    @Parameter("Hook diameter", in: 2...12, step: 0.5, unit: "mm", description: "Thickness of the peg")
    var diameter = 5.0

    @Parameter("Hook length", in: 5...20, step: 1, unit: "mm", description: "How far the peg reaches, from the middle of the plate to its tip")
    var pegLength = 10.0

    @Parameter("Plate length", in: 8...80, step: 1, unit: "mm", description: "The peg stands near one end. At least the peg plus 1 mm each side, so a thicker peg makes it longer.")
    var plateLength = 20.0

    @Parameter("Plate width", in: 4...60, step: 1, unit: "mm", description: "At least the peg plus 1 mm each side, so a thicker peg makes it wider")
    var plateWidth = 10.0

    @Parameter("Plate thickness", in: 1...6, step: 0.5, unit: "mm", description: "The flat back that is stuck to the wall")
    var plateThickness = 2.0

    await Model("hook") {
        Metadata(title: "Tiny hook", description: "Print it as it is in the file, plate down. No supports needed.")
        TinyHook(diameter: diameter, pegLength: pegLength, plateLength: plateLength, plateWidth: plateWidth, plateThickness: plateThickness)
    }
}
