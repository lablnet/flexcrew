// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "flexcrew-desktop-helper",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .executable(name: "flexcrew-desktop-helper", targets: ["FlexCrewDesktopHelper"])
    ],
    targets: [
        .executableTarget(
            name: "FlexCrewDesktopHelper",
            path: "Sources",
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("ApplicationServices"),
                .linkedFramework("CoreGraphics"),
                .linkedFramework("ScreenCaptureKit")
            ]
        )
    ]
)
