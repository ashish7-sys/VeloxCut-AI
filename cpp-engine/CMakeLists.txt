cmake_minimum_required(VERSION 3.16)
project(velox_engine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include_directories(${CMAKE_CURRENT_SOURCE_DIR}/include)

if(EMSCRIPTEN)
  # WebAssembly build via Emscripten (emcmake cmake -B build-wasm && cmake --build build-wasm)
  add_executable(velox_engine src/velox_wasm_bridge.cpp)
  set_target_properties(velox_engine PROPERTIES
    OUTPUT_NAME "velox_engine"
    SUFFIX ".js"
    LINK_FLAGS "--bind -O3 -s MODULARIZE=1 -s EXPORT_NAME='createVeloxEngine' -s ALLOW_MEMORY_GROWTH=1 -s ENVIRONMENT='web,worker'"
  )
elseif(ANDROID)
  # Android NDK shared library (used by Capacitor / Codemagic native builds)
  add_library(velox_engine SHARED src/velox_wasm_bridge.cpp)
  find_library(log-lib log)
  target_link_libraries(velox_engine ${log-lib})
else()
  # Host desktop static library for C++ unit verification
  add_library(velox_engine STATIC src/velox_wasm_bridge.cpp)
endif()
