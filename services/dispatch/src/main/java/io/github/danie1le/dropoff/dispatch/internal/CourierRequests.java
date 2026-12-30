package io.github.danie1le.dropoff.dispatch.internal;

import static io.github.danie1le.dropoff.web.Validated.required;

import io.github.danie1le.dropoff.web.Latitude;
import io.github.danie1le.dropoff.web.Longitude;
import io.github.danie1le.dropoff.web.NotBlankIfPresent;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.jspecify.annotations.Nullable;

/** Request and response bodies of the courier endpoints (tickets #12, #42). */
final class CourierRequests {

    private CourierRequests() {}

    record CreateCourier(
            @Schema(description = "Display name.", example = "Sam Rider") @NotNull @NotBlankIfPresent @Size(max = 200)
            String name) {}

    /** BUSY is set by the system only, so a request for it fails validation with 400 (ticket #42, point 10). */
    record ChangeStatus(
            @Schema(
                    description = "The status the courier asks for.",
                    allowableValues = {"AVAILABLE", "OFFLINE"},
                    example = "AVAILABLE")
            @NotNull
            @Pattern(regexp = "AVAILABLE|OFFLINE", message = "must be AVAILABLE or OFFLINE")
            String status) {

        /** The requested status. {@code @Valid} rejects any other value before this is called. */
        CourierStatus requested() {
            return CourierStatus.valueOf(required(status));
        }
    }

    record UpdateLocation(
            @Schema(description = "Latitude in degrees.", example = "52.3702") @NotNull @Latitude
            Double lat,

            @Schema(description = "Longitude in degrees.", example = "4.8952") @NotNull @Longitude
            Double lng) {

        /** The new position. {@code @Valid} rejects a missing lat or lng before this is called. */
        Position position() {
            return new Position(required(lat), required(lng));
        }
    }

    /** The order the courier accepted and has not delivered yet, with what they need to carry on (ticket #236). */
    record CurrentDelivery(
            @Schema(example = "1042") long orderId,

            @Schema(
                    description = "False on the way to the merchant, true on the way to the customer.",
                    example = "false")
            boolean pickedUp,

            @Schema(example = "Pizza Palace") String merchantName,
            @Schema(example = "1 Dam Square, Amsterdam") String merchantAddress,
            @Schema(example = "52.3731") double pickupLat,
            @Schema(example = "4.8926") double pickupLng,
            @Schema(example = "20 Prinsengracht, Amsterdam") String deliveryAddress,
            @Schema(example = "52.3667") double deliveryLat,
            @Schema(example = "4.8830") double deliveryLng) {}

    /** {@code lat} and {@code lng} are null until the courier sends a first location. */
    record CourierResponse(
            @Schema(example = "7") long id,
            @Schema(example = "Sam Rider") String name,
            CourierStatus status,

            @Schema(description = "Null until the first location.", example = "52.3702") @Nullable
            Double lat,

            @Schema(description = "Null until the first location.", example = "4.8952") @Nullable
            Double lng) {

        static CourierResponse of(Courier courier) {
            @Nullable Position position = courier.position().orElse(null);
            return new CourierResponse(
                    courier.id(),
                    courier.name(),
                    courier.status(),
                    position == null ? null : position.lat(),
                    position == null ? null : position.lng());
        }
    }
}
