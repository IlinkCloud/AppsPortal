sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageBox",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/ui/core/BusyIndicator",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
], function (Controller, MessageBox, ODataModel, BusyIndicator, Filter, FilterOperator, JSONModel, MessageToast) {
    "use strict";

    return Controller.extend("enviarfacturaextfront.controller.MainView", {
        onInit: function () {
            this._setModels();
            this._setDefaultDates();
            this.getReadGoodsReceipt();
        },

        _setModels() {
            this._oAclaModel = new ODataModel({
                serviceUrl: "/odata/v4/aclaraciones/",
                synchronizationMode: "None",
                operationMode: "Server"
            });

            const oGoodsReceiptsModel = new ODataModel({
                serviceUrl: "/odata/v4/goods-receipts/",
                synchronizationMode: "None",
                operationMode: "Server"
            });

            this.getView().setModel(
                oGoodsReceiptsModel,
                "goodsReceipts"
            );

            const oInvoiceExternalModel = new JSONModel({
                InvoiceNumber: "",
                Subtotal: "",
                Total: "",
                InvoiceDate: "",
                PaymentMethod: "",
                PaymentForm: "",
                Currency: ""
            });

            this.getView().setModel(
                oInvoiceExternalModel,
                "invoiceExternal"
            );

            const oDocumentAIModel = new ODataModel({
                serviceUrl: "/document-ai/",
                synchronizationMode: "None"
            });

            this.getView().setModel(oDocumentAIModel, "documentAI");

            const oForeignInvoiceModel = new ODataModel({
                serviceUrl: "/odata/v4/foreign-invoice/",
                synchronizationMode: "None"
            });

            this.getView().setModel(oForeignInvoiceModel, "foreignInvoice");

            this._oAmountFormat = sap.ui.core.format.NumberFormat.getFloatInstance({
                groupingEnabled: true,
                groupingSeparator: ',',
                decimalSeparator: '.',
                minFractionDigits: 2,
                maxFractionDigits: 2
            });
        },

        _setDefaultDates() {
            const oToday = new Date();
            const oStartOfYear = new Date(oToday.getFullYear(), 0, 1); // 1 de enero del año actual

            const oStartDatePicker = this.byId("startDatePicker");
            const oEndDatePicker = this.byId("endDatePicker");

            // Establecer fechas en los DatePickers (sin aplicar filtro aún)
            if (oStartDatePicker) oStartDatePicker.setDateValue(oStartOfYear);
            if (oEndDatePicker) oEndDatePicker.setDateValue(oToday);
        },

        onSearch: function (oEvent) {
            const sQuery = oEvent.getParameter("newValue") ??
                oEvent.getParameter("query") ?? "";

            const oTable = this.byId("docMatList");
            const oBinding = oTable.getBinding("items");

            if (!oBinding) {
                return;
            }

            const sSearch = sQuery.trim();

            if (!sSearch) {
                oBinding.filter([]);
                return;
            }

            const aFilters = [
                "MaterialDocument",
                "PurchaseOrder",
                "PurchaseOrderItem",
                "MaterialDocumentItem",
                "SupplierName",
                "Client",
                "ReferenceDocument",
                "ConditionType"
            ].map(sProperty =>
                new Filter(
                    sProperty,
                    FilterOperator.Contains,
                    sSearch
                )
            );

            const oFilter = new Filter({
                filters: aFilters,
                and: false
            });

            oBinding.filter(oFilter);
        },

        onChangeDate: function () {
            console.log("[onChangeDate] Fechas cambiadas, recargando datos del backend...");

            // Recargar datos desde el backend con las nuevas fechas
            this.getReadGoodsReceipt();
        },

        async getReadGoodsReceipt() {
            BusyIndicator.show(0);

            const oModel = this.getView().getModel("goodsReceipts");
            let oOperation;

            try {
                // Obtener fechas de los DatePickers
                const oStart = this.byId("startDatePicker")?.getDateValue();
                const oEnd = this.byId("endDatePicker")?.getDateValue();

                // Formatear fechas sin conversión UTC
                const formatDate = (d) => {
                    if (!d) return null;

                    const iYear = d.getFullYear();
                    const iMonth = String(d.getMonth() + 1).padStart(2, "0");
                    const iDay = String(d.getDate()).padStart(2, "0");

                    return `${iYear}-${iMonth}-${iDay}`;
                };

                const sFromDate = formatDate(oStart);
                const sToDate = formatDate(oEnd);

                // Crear binding de la función OData
                oOperation = oModel.bindContext("/ReadGoodsReceipt(...)");

                // Establecer parámetros
                if (sFromDate) {
                    oOperation.setParameter("FromDate", sFromDate);
                }

                if (sToDate) {
                    oOperation.setParameter("ToDate", sToDate);
                }

                // Ejecutar función
                await oOperation.invoke();

                // Obtener resultado
                const oContext = oOperation.getBoundContext();
                const aResults = await oContext.requestObject("value");

                const aFacturas = (aResults || []).map(item => ({
                    ...item,
                    DocumentDate: item.DocumentDate
                        ? new Date(item.DocumentDate.replace(/Z$/, ""))
                        : null
                }));

                // Crear modelo JSON para la tabla
                const oJSONModel = new JSONModel({
                    results: aFacturas
                });

                oJSONModel.setSizeLimit(9999);

                this.getView().setModel(oJSONModel, "documents");

                console.log("FACTURAS:", aFacturas);

            } catch (err) {
                console.error("[getReadGoodsReceipt] Error:", err);
                MessageBox.error("Error al cargar documentos");

            } finally {
                BusyIndicator.hide();

                if (oOperation) {
                    oOperation.destroy();
                }
            }
        },

        uploadButton: async function () {
            if (!this._oExternalInvoiceDialog) {
                this._oExternalInvoiceDialog = await this.loadFragment({
                    name: "enviarfacturaextfront.fragment.UploadExternalInvoice"
                });
            }

            this._oExternalInvoiceDialog.open();
        },

        onInvoicePdfChange: function (oEvent) {
            const oFile = oEvent.getParameter("files")?.[0];

            this._oInvoicePdfFile = oFile || null;

            this.byId("selectedPdfName").setText(
                oFile ? oFile.name : "Ningún archivo seleccionado"
            );

            this.byId("btnProcessInvoice").setEnabled(!!oFile);

            this._validateExternalInvoice();
        },

        onProcessInvoice: async function () {

            if (!this._oInvoicePdfFile) {
                MessageBox.warning("Selecciona un archivo PDF.");
                return;
            }

            const oInvoiceModel = this.getView().getModel("invoiceExternal");
            const oDocumentAIModel = this.getView().getModel("documentAI");

            try {
                this._oExternalInvoiceDialog.setBusy(true);

                // Convertir PDF a Base64
                const sPdfBase64 = await this._convertFileToBase64(
                    this._oInvoicePdfFile
                );

                // Crear binding de la operación
                const oOperation = oDocumentAIModel.bindContext(
                    "/ExtraerDatosFactura(...)"
                );
                // Establecer parámetros
                oOperation.setParameter("pdfBase64", sPdfBase64);
                oOperation.setParameter("fileName", this._oInvoicePdfFile.name);

                // Ejecutar operación OData
                await oOperation.invoke();

                // Obtener respuesta
                const oResult = await oOperation.requestObject();

                console.log("Respuesta Document AI:", oResult);

                if (oResult.status !== "DONE") {
                    throw new Error(
                        oResult.mensaje || "No fue posible procesar la factura."
                    );
                }

                // Mapear respuesta al modelo del formulario
                oInvoiceModel.setData({
                    InvoiceNumber: oResult.NumeroFactura ?? "",
                    Subtotal: oResult.Subtotal ?? "",
                    Total: oResult.Total ?? "",
                    InvoiceDate: oResult.FechaFactura ?? "",
                    PaymentMethod: oResult.MetodoPago ?? "",
                    PaymentForm: oResult.PaymentForm ?? "99",
                    Currency: oResult.Moneda ?? ""
                });

                this._validateExternalInvoice();

                MessageToast.show("Factura procesada correctamente.");

                // Liberar binding
                oOperation.destroy();

            } catch (oError) {
                console.error("Error al procesar la factura:", oError);
                MessageBox.error("Ocurrió un error al procesar la factura.");
            } finally {
                this._oExternalInvoiceDialog.setBusy(false);
            }

        },
        onCerrarDialog: function () {
            this._clearExternalInvoice();
            this._oExternalInvoiceDialog.close();
        },
        _clearExternalInvoice: function () {
            const oInvoiceModel = this.getView().getModel("invoiceExternal");

            // Limpiar datos del formulario
            oInvoiceModel.setData({
                InvoiceNumber: "",
                Subtotal: "",
                Total: "",
                InvoiceDate: "",
                PaymentMethod: "",
                PaymentForm: "",
                Currency: ""
            });

            // Limpiar archivo PDF
            this._oInvoicePdfFile = null;

            // Restablecer FileUploader
            this.byId("invoicePdfUploader").clear();

            // Restablecer nombre del archivo
            this.byId("selectedPdfName").setText("Ningún archivo seleccionado");

            // Deshabilitar procesamiento
            this.byId("btnProcessInvoice").setEnabled(false);
        },
        _convertFileToBase64: function (oFile) {
            return new Promise((resolve, reject) => {
                const oReader = new FileReader();

                oReader.onload = function (oEvent) {
                    const sBase64 = oEvent.target.result.split(",")[1];
                    resolve(sBase64);
                };

                oReader.onerror = function () {
                    reject(new Error("No fue posible leer el archivo PDF."));
                };

                oReader.readAsDataURL(oFile);
            });
        },

        formatAmount: function (value) {
            if (value === null || value === undefined || value === "") {
                return "";
            }

            return this._oAmountFormat.format(Number(value));
        },

        onExternalInvoiceFieldChange: function () {
            this._validateExternalInvoice();
        },

        _validateExternalInvoice: function () {
            const oModel = this.getView().getModel("invoiceExternal");
            const oData = oModel.getData();

            const oUploader = this.byId("invoicePdfUploader");
            const oFile = oUploader.getFocusDomRef()?.files?.[0];

            const bHasPdf = !!oFile &&
                oFile.type === "application/pdf";

            const bValid =
                !!oData.InvoiceNumber?.trim() &&
                oData.Subtotal !== null &&
                oData.Subtotal !== undefined &&
                oData.Subtotal !== "" &&
                Number.isFinite(Number(oData.Subtotal)) &&
                Number(oData.Subtotal) > 0 &&
                oData.Total !== null &&
                oData.Total !== undefined &&
                oData.Total !== "" &&
                Number.isFinite(Number(oData.Total)) &&
                Number(oData.Total) > 0 &&
                !!oData.InvoiceDate &&
                !!oData.PaymentForm &&
                !!oData.Currency &&
                bHasPdf;

            this.byId("btnUploadExternalInvoice").setEnabled(bValid);

            return bValid;
        },
        onUploadExternalInvoice: async function () {

            if (!this._validateExternalInvoice()) {
                sap.m.MessageToast.show(
                    "Completa todos los campos y selecciona un PDF válido."
                );
                return;
            }

            // Verificar que exista el PDF seleccionado
            if (!this._oInvoicePdfFile) {
                sap.m.MessageToast.show(
                    "Selecciona un archivo PDF."
                );
                return;
            }

            // Ejecutar creación de factura
            await this.onCreateForeignInvoice();
        },

        _getSelectedInvoiceItems: function () {
            const oTable = this.byId("docMatList");
            const aSelectedRows = oTable.getSelectedItems();

            return aSelectedRows.map(oItem => {
                const oRow = oItem.getBindingContext("documents").getObject();

                return {
                    MaterialDocument: oRow.MaterialDocument,
                    MaterialDocumentItem: String(oRow.MaterialDocumentItem),
                    MaterialDocumentYear: String(oRow.MaterialDocumentYear),
                    PurchaseOrder: oRow.PurchaseOrder,
                    PurchaseOrderItem: String(oRow.PurchaseOrderItem),
                    Supplier: oRow.Supplier,
                    QuantityInEntryUnit: Number(oRow.QuantityInEntryUnit),
                    GoodsReceiptAmount: Number(oRow.GoodsReceiptAmount),
                    DocumentCurrency: oRow.DocumentCurrency
                };
            });
        },

        onCreateForeignInvoice: async function () {

            const oInvoiceModel = this.getView().getModel("invoiceExternal");
            const oForeignInvoiceModel = this.getView().getModel("foreignInvoice");

            let oOperation;

            try {
                this._oExternalInvoiceDialog.setBusy(true);

                const oInvoice = oInvoiceModel.getData();

                // Obtener entradas de mercancía seleccionadas
                const aItems = this._getSelectedInvoiceItems();

                if (!aItems.length) {
                    throw new Error("Selecciona al menos una entrada de mercancía.");
                }

                // Validar archivo PDF
                if (!this._oInvoicePdfFile) {
                    throw new Error("No se ha seleccionado el PDF de la factura.");
                }

                // Convertir PDF a Base64
                const sPdfBase64 = await this._convertFileToBase64(
                    this._oInvoicePdfFile
                );

                // Construir payload
                const oPayload = {
                    tipoDocumento: "I",
                    numeroFactura: oInvoice.InvoiceNumber,
                    fechaFactura: oInvoice.InvoiceDate,
                    subtotal: Number(oInvoice.Subtotal),
                    total: Number(oInvoice.Total),
                    metodoPago: oInvoice.PaymentMethod,
                    moneda: oInvoice.Currency,
                    AceptarDesviacion: false,
                    Items: aItems,
                    Anexo: {
                        FileName: this._oInvoicePdfFile.name,
                        MimeType: this._oInvoicePdfFile.type || "application/pdf",
                        FileBase64: sPdfBase64
                    }
                };

                console.log("Payload CreateForeignInvoice:", oPayload);

                // Crear binding de la acción OData
                oOperation = oForeignInvoiceModel.bindContext(
                    "/CreateForeignInvoice(...)"
                );

                // Enviar parámetros
                Object.entries(oPayload).forEach(([sKey, vValue]) => {
                    oOperation.setParameter(sKey, vValue);
                });


                // Ejecutar acción
                await oOperation.invoke();

                // Recuperar respuesta
                const oResult = await oOperation.getBoundContext().requestObject();

                console.log("Respuesta CreateForeignInvoice:", oResult);

                // Preparar resultados
                const aResults = [
                    {
                        label: "Registro de factura extranjera",
                        message: `Factura registrada correctamente. ID: ${oResult.SupplierInvoice || "sin ID"}`,
                        icon: "sap-icon://accounting-document-verification",
                        success: true
                    },
                    {
                        label: "Documento PDF",
                        message: `Archivo ${this._oInvoicePdfFile.name} enviado correctamente.`,
                        icon: "sap-icon://pdf-attachment",
                        success: true
                    }
                ];

                // Limpiar formulario y archivo
                this._clearExternalInvoice();

                // Liberar estado Busy antes de cerrar
                this._oExternalInvoiceDialog.setBusy(false);

                // Cerrar fragmento de carga
                this._oExternalInvoiceDialog.close();

                // Mostrar resultados
                this._showResultDialog(aResults);


            } catch (oError) {
                console.error("Error al registrar factura:", oError);

                MessageBox.error(
                    oError.message || "Ocurrió un error al registrar la factura."
                );

            } finally {
                oOperation?.destroy();
                if (this._oExternalInvoiceDialog?.isOpen()) {
                    this._oExternalInvoiceDialog.setBusy(false);
                }
            }
        },

        _showResultDialog: function (aResults) {
            const oController = this;

            const oVBox = new sap.m.VBox({
                items: aResults.map(function (item) {
                    return new sap.m.VBox({
                        items: [
                            new sap.m.ObjectStatus({
                                text: item.label,
                                icon: item.icon,
                                state: item.success ? "Success" : "Error"
                            }),
                            new sap.m.Text({
                                text: item.message
                            }).addStyleClass("sapUiSmallMarginBottom")
                        ]
                    }).addStyleClass("sapUiSmallMarginBottom");
                })
            });

            const oDialog = new sap.m.Dialog({
                title: "Resultados",
                content: oVBox,
                beginButton: new sap.m.Button({
                    text: "Cerrar",
                    press: function () {
                        oDialog.close();
                    }
                }),
                afterClose: async function () {
                    try {
                        await oController.getReadGoodsReceipt();

                        console.log(
                            "[_showResultDialog] Tabla recargada al cerrar dialog"
                        );
                    } finally {
                        oDialog.destroy();
                    }
                }
            }).addStyleClass(
                "sapUiResponsivePadding--content sapUiResponsivePadding--header sapUiResponsivePadding--footer sapUiResponsivePadding--subHeader"
            );

            oDialog.open();
        },
    });
});