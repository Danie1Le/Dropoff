package io.github.danie1le.dropoff.dispatch.internal;

import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.ChangeStatus;
import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.CourierResponse;
import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.CreateCourier;
import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.CurrentDelivery;
import io.github.danie1le.dropoff.dispatch.internal.CourierRequests.UpdateLocation;
import io.github.danie1le.dropoff.web.ProblemResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

/** Courier endpoints under {@code /api/v1/couriers} (tickets #9, #12, #42). */
@RestController
@RequestMapping("/couriers")
class CourierController {

    private final CourierService service;

    CourierController(CourierService service) {
        this.service = service;
    }

    @ApiResponse(
            responseCode = "201",
            description = "Created.",
            headers = @Header(name = HttpHeaders.LOCATION, description = "URL of the new courier."))
    @Operation(summary = "Register a courier", description = "Creates a courier with no location yet.")
    @PostMapping
    ResponseEntity<CourierResponse> create(@Valid @RequestBody CreateCourier request) {
        Courier courier = service.create(request.name());
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(courier.id())
                .toUri();
        return ResponseEntity.created(location).body(CourierResponse.of(courier));
    }

    @ProblemResponse(status = 404, codes = "COURIER_NOT_FOUND")
    @Operation(summary = "Get a courier")
    @GetMapping("/{id}")
    CourierResponse get(@PathVariable long id) {
        return CourierResponse.of(service.get(id));
    }

    @ApiResponse(
            responseCode = "200",
            description = "The order the courier accepted and has not delivered yet.",
            content = @Content(schema = @Schema(implementation = CurrentDelivery.class)))
    @ApiResponse(responseCode = "204", description = "The courier has no delivery.")
    @ProblemResponse(status = 404, codes = "COURIER_NOT_FOUND")
    @Operation(
            summary = "Get the courier current delivery",
            description =
                    "For a courier who lost the answer to an accept or restarted: the order they accepted, until it is delivered. 204 means they have none; an offer they have not answered is in offers/current. With two orders, the one already picked up comes first.")
    @GetMapping("/{id}/deliveries/current")
    ResponseEntity<CurrentDelivery> currentDelivery(@PathVariable long id) {
        return service.currentDelivery(id)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @ProblemResponse(status = 404, codes = "COURIER_NOT_FOUND")
    @ProblemResponse(
            status = 409,
            codes = {"COURIER_LOCATION_UNKNOWN", "COURIER_BUSY", "COURIER_HAS_ACTIVE_DELIVERY"})
    @Operation(
            summary = "Go available or offline",
            description =
                    "Only AVAILABLE and OFFLINE can be requested; BUSY is set by the system when the courier is offered an order. Going AVAILABLE answers BUSY when a waiting order was offered straight away, and so does asking again while that offer is open: read offers/current next.")
    @PatchMapping("/{id}/status")
    CourierResponse changeStatus(@PathVariable long id, @Valid @RequestBody ChangeStatus request) {
        return CourierResponse.of(service.changeStatus(id, request.requested()));
    }

    @ProblemResponse(status = 404, codes = "COURIER_NOT_FOUND")
    @Operation(
            summary = "Report the courier location",
            description = "Replaces the courier position. Couriers send this every few seconds while working.")
    @PutMapping("/{id}/location")
    CourierResponse moveTo(@PathVariable long id, @Valid @RequestBody UpdateLocation request) {
        return CourierResponse.of(service.moveTo(id, request.position()));
    }
}
