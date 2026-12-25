import Cadova
import Foundation
import Testing
@testable import TinyHook

private let lean = 15 * Double.pi / 180

private func evaluate<T: Sendable>(_ hook: TinyHook, _ body: @Sendable @escaping (GeometryEvaluator, TinyHook) async -> T) async throws -> T {
    try await ModelFileGenerator.evaluate(environment: { _ in }) { evaluator in
        await body(evaluator, hook)
    }
}

/// Worked out by hand. The peg's axis leaves the middle of the plate and leans back 15°, so its top face, a hook
/// length along the axis, is centred t / 2 + L cos 15° up. That face is chamfered to the radius less 0.4, and its rim
/// at the back is the highest point: (r - 0.4) sin 15° higher.
///   standard, 5 mm peg 10 long on 20 × 10 × 2:  1 + 9.659 + 2.1 × 0.2588 = 11.203
///   8 mm peg 20 long on 30 × 16 × 3:  1.5 + 19.319 + 3.6 × 0.2588 = 21.751. Its centre is 4 + 2.5 = 6.5 from the
///   plate's end, at x = 23.5, and its tip leans back 20 sin 15° + 4 cos 15° = 9.04 at most, to 14.46, still on the plate.
/// Nothing reaches outside the plate or below it.
@Test(arguments: [
    (TinyHook(diameter: 5), 20.0, 10.0, 11.203),
    (TinyHook(diameter: 8, pegLength: 20, plateLength: 30, plateWidth: 16, plateThickness: 3), 30.0, 16.0, 21.751),
])
private func `the hook has the calculated size, is one solid and stands flat`(hook: TinyHook, length: Double, width: Double, top: Double) async throws {
    let (bounds, pieces) = try await evaluate(hook) { e, hook in
        (await e.bounds(of: hook), await e.components(of: hook).count)
    }
    let box = try #require(bounds)
    #expect(abs(box.minimum.x) < 0.001 && abs(box.maximum.x - length) < 0.001, "\(box)")
    #expect(abs(box.minimum.y) < 0.001 && abs(box.maximum.y - width) < 0.001, "\(box)")
    #expect(abs(box.minimum.z) < 0.001, "flat on the bed: \(box.minimum.z)")
    #expect(abs(box.maximum.z - top) < 0.02, "\(box.maximum.z)")
    #expect(pieces == 1)
}

/// Away from the peg the plate is as thick as set
@Test(arguments: [2.0, 3.5])
private func `the plate has the set thickness`(thickness: Double) async throws {
    let zs = try await evaluate(TinyHook(diameter: 5, plateThickness: thickness)) { e, hook in
        await e.surfaces(of: hook, from: Vector3D(3, 5, 50), in: .negativeZ).map(\.position.z)
    }
    #expect(zs.count == 2)
    #expect(abs(zs[0] - thickness) < 0.001 && abs(zs[1]) < 0.001, "\(zs)")
}

/// On the standard hook, 6 up, the peg's axis is 5 above where it leaves the plate, so 5 tan 15° = 1.34 back from
/// x = 15, at 13.66. Cut level, the leaning peg is 5 / cos 15° = 5.18 across, so a ray along it meets the peg at 11.07
/// and 16.25.
@Test func `the peg leans back 15 degrees and has the set diameter`() async throws {
    let xs = try await evaluate(TinyHook(diameter: 5)) { e, hook in
        await e.surfaces(of: hook, from: Vector3D(-10, 5, 6), in: .positiveX).map(\.position.x)
    }
    #expect(xs.count == 2)
    let axis = 15 - 5 * tan(lean), half = 2.5 / cos(lean)
    #expect(abs(xs[0] - (axis - half)) < 0.05 && abs(xs[1] - (axis + half)) < 0.05, "\(xs)")
}

/// The tip is a hook length along the leaning axis: on a 20 long peg, the longest, its top face is centred
/// 1 + 20 cos 15° = 20.32 up, at x = 15 - 20 sin 15° = 9.82. A ray down through that centre meets the top face there.
@Test func `the peg has the set length`() async throws {
    let zs = try await evaluate(TinyHook(diameter: 5, pegLength: 20)) { e, hook in
        await e.surfaces(of: hook, from: Vector3D(15 - 20 * sin(lean), 5, 100), in: .negativeZ).map(\.position.z)
    }
    #expect(abs(zs[0] - (1 + 20 * cos(lean))) < 0.01, "\(zs)")
}

/// A plate set narrower or shorter than the peg is made 1 mm bigger than the peg on each side, so the peg's foot is
/// on it: an 8 mm peg on a plate set to 8 × 4 gets a 10 × 10 plate, with the peg in its middle.
@Test func `the plate is never smaller than the peg`() async throws {
    let hook = TinyHook(diameter: 8, plateLength: 8, plateWidth: 4)
    let (bounds, pieces) = try await evaluate(hook) { e, hook in
        (await e.bounds(of: hook), await e.components(of: hook).count)
    }
    let box = try #require(bounds)
    #expect(abs(box.maximum.x - 10) < 0.001 && abs(box.size.y - 10) < 0.001 && abs(box.minimum.z) < 0.001, "\(box)")
    #expect(hook.pegInset == 5)
    #expect(pieces == 1)
}
