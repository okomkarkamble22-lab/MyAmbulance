# MyAmbulance – Ambulance Management & Fleet Management Implementation Report

**Project:** MyAmbulance  
**Module:** Ambulance Management & Fleet Management  
**Technology:** React, Node.js, Express, MongoDB, Mongoose  
**Branch:** feature/ambulance-management  
**Report date:** 27 December 2026

## 1. Introduction

This module provides ambulance registration, fleet administration, operational status management, availability management and ambulance discovery within the existing MyAmbulance application.

The implementation extends the existing backend and frontend rather than creating a separate application.

## 2. Backend Implementation

### 2.1 Ambulance Model

The ambulance model supports:
- Registration number and vehicle category.
- Hospital association and assigned driver.
- Vehicle model, manufacturer and manufacturing year.
- Seating capacity and ambulance facilities.
- GeoJSON location information.
- Operational status and availability status.
- Active/inactive fleet state.

Supported categories:
- BASIC
- BLS
- ALS
- ICU

Supported operational statuses:
- READY
- MAINTENANCE
- OUT_OF_SERVICE

Supported availability statuses:
- AVAILABLE
- RESERVED
- UNAVAILABLE

### 2.2 Registration and Validation

The registration functionality includes:
- Registration number validation and normalization.
- Duplicate registration prevention.
- Hospital association validation.
- Driver eligibility checks.
- Facility and vehicle specification validation.
- Safe handling of accepted request fields.

### 2.3 Fleet Management

The backend supports:
- Listing ambulances.
- Filtering by category, registration number, hospital and status.
- Pagination and sorting.
- Retrieving ambulance details.
- Updating ambulance information.
- Activating and deactivating ambulances.
- Protected permanent deletion.

### 2.4 Availability and Operational Status

Operational status changes follow defined transition rules.

Availability is controlled by eligibility requirements. An ambulance cannot be made publicly available if it is inactive, not operationally ready or otherwise ineligible.

Booking-related reservations are protected by backend business rules. The booking lifecycle controls reservation and release rather than allowing arbitrary manual availability changes.

### 2.5 Location-Based Discovery

The public ambulance discovery functionality supports:
- Searching eligible available ambulances.
- Filtering by category and hospital.
- Longitude and latitude validation.
- Nearby ambulance search using GeoJSON.
- Optional maximum-distance filtering.

Public responses avoid exposing private driver information.

### 2.6 Authorization and Data Protection

The implementation includes:
- Authentication and role-based authorization.
- Hospital ownership restrictions.
- Administrative fleet-management access.
- Protection against unauthorized hospital fleet updates.
- Protection against unsafe changes while bookings are active.
- Booking-history protection for permanent deletion.

## 3. Frontend Implementation

### 3.1 Admin Dashboard

The Admin Dashboard includes ambulance fleet-management functionality for:
- Viewing registered ambulances.
- Searching and filtering the fleet.
- Registering ambulances.
- Editing ambulance information.
- Managing fleet activation.
- Managing operational information.

### 3.2 Hospital Dashboard

The Hospital Dashboard includes:
- Hospital-specific fleet management.
- Ambulance registration.
- Ambulance editing.
- Registration-number search.
- Category filtering.
- Operational status controls.
- Activation and deactivation controls.
- Recent booking information.

The hospital interface uses the existing backend authorization and ownership rules.

### 3.3 API Integration

The frontend ambulance service provides API functions for:
- Listing and searching ambulances.
- Retrieving ambulance details.
- Creating and updating ambulances.
- Updating availability and operational status.
- Activating and deactivating ambulances.
- Protected permanent deletion.

## 4. Testing and Verification

The following verification was performed:

| Verification | Result |
|---|---|
| Backend automated test suite | Passed |
| Backend service and API tests | Passed |
| Ambulance validation tests | Passed |
| Frontend production build | Passed |
| Git whitespace check | Passed |
| Admin and Hospital Dashboard compilation | Passed |

The previously recorded full backend test run passed 18 suites and 270 tests. The latest full test run also completed successfully.

The frontend production build completed successfully using Vite. A large JavaScript chunk-size warning remains non-blocking.

## 5. Known Limitations

The following capabilities are not claimed as completed by this module:
- Ambulance fare and pricing calculation.
- Advanced fare estimation.
- Production GPS hardware integration.
- Production deployment verification.

These can be addressed in future development without replacing the current fleet-management implementation.

## 6. Conclusion

The Ambulance Management & Fleet Management module has been extended across the existing MyAmbulance backend and frontend.

The implementation includes ambulance registration, fleet administration, validation, authorization, operational status management, availability protection, location-based discovery and Admin/Hospital Dashboard integration.

Automated backend tests and the frontend production build have passed.

The module is ready for final integration review and submission, subject to the remaining manual workflow checks and GitHub delivery.

